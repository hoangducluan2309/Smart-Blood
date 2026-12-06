import type { Response } from 'express';
import zlib from 'node:zlib';

import type { PaginationMeta } from '../types/domain.js';

const JSON_GZIP_THRESHOLD_BYTES = 1024;

export function sendSuccess<T>(options: {
  res: Response;
  data: T;
  statusCode?: number;
  message?: string;
  pagination?: PaginationMeta;
}): void {
  const { res, data, statusCode = 200, message, pagination } = options;
  const payload: Record<string, unknown> = { success: true, data };
  if (message) {
    payload.message = message;
  }
  if (pagination) {
    payload.pagination = pagination;
  }

  const acceptEncoding = String(res.req?.headers['accept-encoding'] ?? '');
  if (!acceptEncoding.includes('gzip')) {
    res.status(statusCode).json(payload);
    return;
  }

  const jsonString = JSON.stringify(payload);
  if (Buffer.byteLength(jsonString, 'utf8') < JSON_GZIP_THRESHOLD_BYTES) {
    res.status(statusCode).type('application/json; charset=utf-8').send(jsonString);
    return;
  }

  zlib.gzip(jsonString, (err, compressed) => {
    if (err || res.headersSent) {
      if (!res.headersSent) {
        res.status(statusCode).type('application/json; charset=utf-8').send(jsonString);
      }
      return;
    }
    res.status(statusCode);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.send(compressed);
  });
}
