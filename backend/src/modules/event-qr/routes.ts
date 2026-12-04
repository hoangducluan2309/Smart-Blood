import { Router } from 'express';

import { requireRole, verifyJwt } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/async-handler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  bulkApproveSchema,
  createEventSchema,
  eventIdParamSchema,
  listApprovalsQuerySchema,
  listEventsQuerySchema,
  qrDownloadQuerySchema,
  updateApprovalSchema,
  updateEventSchema,
  updateEventStatusSchema,
  type BulkApproveInput,
  type CreateEventInput,
  type ListApprovalsQuery,
  type ListEventsQuery,
  type QrDownloadQuery,
  type UpdateApprovalInput,
  type UpdateEventInput,
  type UpdateEventStatusInput,
} from './schemas.js';
import {
  approveDonorRegistration,
  bulkApproveDonorRegistrations,
  createDonationEvent,
  editDonationEvent,
  generateEventQrAsset,
  getEventDisplayQueue,
  getEventProgressSummary,
  listDonationEvents,
  listDonorRegistrations,
  listPublicEvents,
  removeDonationEvent,
  updateEventStatus,
} from './service.js';

export const eventQrRouter = Router();

eventQrRouter.get(
  '/public',
  asyncHandler(async (_req, res) => {
    const data = await listPublicEvents();
    sendSuccess({ res, data });
  }),
);

eventQrRouter.get(
  '/approvals',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateQuery(listApprovalsQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as ListApprovalsQuery;
    const result = await listDonorRegistrations(query);
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

eventQrRouter.patch(
  '/approvals/:id',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(eventIdParamSchema),
  validateBody(updateApprovalSchema),
  asyncHandler(async (req, res) => {
    try {
      const input = req.body as UpdateApprovalInput;
      const data = await approveDonorRegistration({
        checkInId: String(req.params.id),
        input,
        nguoiDuyet: req.user!.email,
      });
      sendSuccess({
        res,
        data,
        message:
          input.trangThaiDuyet === 'DA_DUYET'
            ? 'Đã phê duyệt lịch đăng ký hiến máu thành công'
            : 'Đã từ chối lịch đăng ký hiến máu',
      });
    } catch (err) {
      console.error('[APPROVE_ERROR]', err);
      throw err;
    }
  }),
);

eventQrRouter.post(
  '/approvals/bulk-approve',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateBody(bulkApproveSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as BulkApproveInput;
    const data = await bulkApproveDonorRegistrations({
      input,
      nguoiDuyet: req.user!.email,
    });
    sendSuccess({
      res,
      data,
      message: `Đã phê duyệt hàng loạt ${data.approvedCount} đơn đăng ký`,
    });
  }),
);

eventQrRouter.post(
  '/',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateBody(createEventSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as CreateEventInput;
    const data = await createDonationEvent({
      input,
      createdBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, statusCode: 201, message: 'Tạo sự kiện hiến máu thành công' });
  }),
);

eventQrRouter.get(
  '/',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'),
  validateQuery(listEventsQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as ListEventsQuery;
    const result = await listDonationEvents(query);
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

eventQrRouter.get(
  '/:id/display-queue',
  validateParams(eventIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await getEventDisplayQueue(String(req.params.id));
    sendSuccess({ res, data });
  }),
);

eventQrRouter.get(
  '/:id/progress',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(eventIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await getEventProgressSummary(String(req.params.id));
    sendSuccess({ res, data });
  }),
);

eventQrRouter.get(
  '/:id/qr-download',
  validateParams(eventIdParamSchema),
  validateQuery(qrDownloadQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as QrDownloadQuery;
    const asset = await generateEventQrAsset({
      eventId: String(req.params.id),
      format: query.format,
      baseUrl: query.baseUrl,
    });
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=3600');
    res.setHeader('Content-Type', asset.contentType);
    res.setHeader('Content-Disposition', `inline; filename="${asset.filename}"`);
    res.status(200).send(asset.body);
  }),
);

eventQrRouter.patch(
  '/:id/status',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(eventIdParamSchema),
  validateBody(updateEventStatusSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as UpdateEventStatusInput;
    const data = await updateEventStatus({
      eventId: String(req.params.id),
      trangThai: body.trangThai,
      updatedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data });
  }),
);

eventQrRouter.put(
  '/:id',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(eventIdParamSchema),
  validateBody(updateEventSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as UpdateEventInput;
    const data = await editDonationEvent({
      eventId: String(req.params.id),
      input,
      updatedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Cập nhật sự kiện hiến máu thành công' });
  }),
);

eventQrRouter.delete(
  '/:id',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(eventIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await removeDonationEvent({
      eventId: String(req.params.id),
      deletedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: `Đã xóa sự kiện ${data.maSuKien}` });
  }),
);
