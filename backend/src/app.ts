import cors from 'cors';
import express, { type Express } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import helmet from 'helmet';

import { checkDatabaseReadiness } from './config/database.js';
import { isCorsOriginAllowed } from './config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestContext } from './middleware/request-context.js';
import {
  adminUsersRouter,
  authRouter,
  donorPortalRouter,
} from './modules/donor-portal/routes.js';
import { eventQrRouter } from './modules/event-qr/routes.js';
import { emergencyRouter, hospitalRouter } from './modules/hospital/routes.js';
import { inventoryRouter, vaultRouter } from './modules/inventory-vault/routes.js';
import { medicalWorkflowRouter } from './modules/medical-workflow/routes.js';
import { publicCheckInRouter } from './modules/public-checkin/routes.js';
import { AppError } from './shared/app-error.js';
import { asyncHandler } from './shared/async-handler.js';

function registerHealthRoutes(app: Express): void {
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        status: 'ok',
        service: 'smartblood-api',
        timestamp: new Date().toISOString(),
      },
    });
  });

  app.get(
    '/api/health/ready',
    asyncHandler(async (_req, res) => {
      const ready = await checkDatabaseReadiness();
      if (!ready) {
        res.status(503).json({
          success: false,
          error: { code: 'DATABASE_NOT_READY', message: 'Kết nối CSDL chưa sẵn sàng' },
        });
        return;
      }
      res.status(200).json({ success: true, data: { status: 'ready' } });
    }),
  );
}

function registerApiRouters(app: Express): void {
  app.use('/api/v1/events', eventQrRouter);
  app.use('/api/v1/public/checkin', publicCheckInRouter);
  app.use('/api/v1/medical', medicalWorkflowRouter);
  app.use('/api/v1/inventory', inventoryRouter);
  app.use('/api/v1/vault', vaultRouter);
  app.use('/api/v1/hospital', hospitalRouter);
  app.use('/api/v1/emergency', emergencyRouter);
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/donor', donorPortalRouter);
  app.use('/api/v1/admin/users', adminUsersRouter);
}

function registerFrontendSpa(app: Express): void {
  const candidates = [
    path.resolve(process.cwd(), '../frontend/dist'),
    path.resolve(process.cwd(), 'frontend/dist'),
  ];
  const distDir = candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html')));
  if (!distDir) return;

  const indexHtmlPath = path.join(distDir, 'index.html');
  const assetsDir = path.join(distDir, 'assets');
  const gzipCache = new Map<string, { gz: Buffer; contentType: string }>();

  const getMimeType = (filePath: string): string => {
    if (filePath.endsWith('.js')) return 'application/javascript; charset=utf-8';
    if (filePath.endsWith('.css')) return 'text/css; charset=utf-8';
    if (filePath.endsWith('.svg')) return 'image/svg+xml; charset=utf-8';
    if (filePath.endsWith('.html')) return 'text/html; charset=utf-8';
    return 'application/octet-stream';
  };

  app.use('/assets', (req, res, next) => {
    const cleanRel = req.path.replace(/^\/+/, '');
    const fullPath = path.resolve(assetsDir, cleanRel);
    if (!fullPath.startsWith(assetsDir + path.sep) || !fs.existsSync(fullPath)) {
      next();
      return;
    }
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    if (acceptEncoding.includes('gzip') && /\.(js|css|svg)$/.test(cleanRel)) {
      let cached = gzipCache.get(fullPath);
      if (!cached) {
        cached = {
          gz: zlib.gzipSync(fs.readFileSync(fullPath)),
          contentType: getMimeType(fullPath),
        };
        gzipCache.set(fullPath, cached);
      }
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
      res.send(cached.gz);
      return;
    }
    next();
  });

  app.use(
    '/assets',
    express.static(assetsDir, {
      maxAge: '7d',
      immutable: true,
    }),
  );
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      next();
      return;
    }
    const acceptEncoding = String(req.headers['accept-encoding'] ?? '');
    if (acceptEncoding.includes('gzip') && fs.existsSync(indexHtmlPath)) {
      let cachedHtml = gzipCache.get(indexHtmlPath);
      if (!cachedHtml) {
        cachedHtml = {
          gz: zlib.gzipSync(fs.readFileSync(indexHtmlPath)),
          contentType: 'text/html; charset=utf-8',
        };
        gzipCache.set(indexHtmlPath, cachedHtml);
      }
      res.setHeader('Content-Type', cachedHtml.contentType);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(cachedHtml.gz);
      return;
    }
    res.sendFile(indexHtmlPath);
  });
}

function registerNotFoundHandler(app: Express): void {
  app.use((_req, _res, next) => {
    next(
      new AppError({
        message: 'Không tìm thấy đường dẫn API yêu cầu',
        statusCode: 404,
        code: 'NOT_FOUND',
      }),
    );
  });
}

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(
    cors({
      origin: (origin, callback) => callback(null, isCorsOriginAllowed(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(requestContext);

  registerHealthRoutes(app);
  registerApiRouters(app);
  registerFrontendSpa(app);
  registerNotFoundHandler(app);
  app.use(errorHandler);
  return app;
}
