import { Router } from 'express';

import { requireRole, verifyJwt } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/async-handler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  bagIdParamSchema,
  createManualBloodBagsSchema,
  emergencyVaultUnlockSchema,
  fefoListQuerySchema,
  quarantineListQuerySchema,
  recordLabResultSchema,
  requestIdParamSchema,
  requestVaultUnlockSchema,
  vaultOtpUnlockSchema,
  type FefoListQuery,
  type CreateManualBloodBagsInput,
  type QuarantineListQuery,
  type RecordLabResultInput,
  type RequestVaultUnlockInput,
} from './schemas.js';
import {
  emergencyRareBloodVaultUnlock,
  createManualBloodBags,
  getInventoryOverview,
  listFefoBloodBags,
  listMaskedRareDonors,
  listQuarantineBloodBags,
  listSecurityAuditLogs,
  listVaultUnlockHistory,
  recordBloodBagLabResult,
  requestRareBloodVaultUnlock,
  revealRareBloodVaultContact,
  unlockRareBloodVaultWithOtp,
} from './service.js';

export const inventoryRouter = Router();
export const vaultRouter = Router();

inventoryRouter.get(
  '/summary',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  asyncHandler(async (_req, res) => {
    const data = await getInventoryOverview();
    sendSuccess({ res, data });
  }),
);

inventoryRouter.get(
  '/fefo-list',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  validateQuery(fefoListQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as FefoListQuery;
    const result = await listFefoBloodBags(query);
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

inventoryRouter.get(
  '/quarantine',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  validateQuery(quarantineListQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as QuarantineListQuery;
    const result = await listQuarantineBloodBags(query);
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

inventoryRouter.post(
  '/manual',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  validateBody(createManualBloodBagsSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as CreateManualBloodBagsInput;
    const data = await createManualBloodBags({
      input,
      actorId: req.user!.userId,
      actorRole: req.user!.vaiTro,
      hospitalId: req.user!.hospitalId ?? null,
    });
    sendSuccess({
      res,
      statusCode: 201,
      data,
      message: `Đã nhập ${data.length} túi máu vào kho thành công`,
    });
  }),
);

inventoryRouter.post(
  '/blood-bag/:id/lab-result',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  validateParams(bagIdParamSchema),
  validateBody(recordLabResultSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RecordLabResultInput;
    const data = await recordBloodBagLabResult({
      bloodBagId: String(req.params.id),
      input,
      reviewedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Cập nhật kết quả xét nghiệm sàng lọc thành công' });
  }),
);

inventoryRouter.get(
  '/audit-logs',
  verifyJwt,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const data = await listSecurityAuditLogs();
    sendSuccess({ res, data });
  }),
);

vaultRouter.get(
  '/donors',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF'),
  asyncHandler(async (_req, res) => {
    const data = await listMaskedRareDonors();
    sendSuccess({ res, data });
  }),
);

vaultRouter.get(
  '/unlock-history',
  verifyJwt,
  requireRole('ADMIN'),
  asyncHandler(async (_req, res) => {
    const data = await listVaultUnlockHistory();
    sendSuccess({ res, data });
  }),
);

vaultRouter.post(
  '/emergency-unlock',
  verifyJwt,
  requireRole('HOSPITAL_STAFF'),
  validateBody(emergencyVaultUnlockSchema),
  asyncHandler(async (req, res) => {
    const data = await emergencyRareBloodVaultUnlock({
      requesterId: req.user!.userId,
      input: req.body,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message: 'Đã mở két khẩn cấp. Thông tin chỉ hiển thị trong 15 phút và thao tác đã được ghi nhận.',
    });
  }),
);

vaultRouter.post(
  '/request-unlock',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF'),
  validateBody(requestVaultUnlockSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RequestVaultUnlockInput;
    const data = await requestRareBloodVaultUnlock({
      requesterId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      statusCode: 201,
      message: 'Đã gửi yêu cầu mở két; mã OTP đã được gửi qua email để nhập ở Bước 3',
    });
  }),
);

vaultRouter.post(
  '/unlock-with-otp',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF'),
  validateBody(vaultOtpUnlockSchema),
  asyncHandler(async (req, res) => {
    const data = await unlockRareBloodVaultWithOtp({
      requesterId: req.user!.userId,
      input: req.body,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message: 'OTP hợp lệ; đã mở quyền xem thông tin trong 15 phút',
    });
  }),
);

vaultRouter.get(
  '/:requestId/reveal',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF'),
  validateParams(requestIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await revealRareBloodVaultContact({
      requestId: String(req.params.requestId),
      viewerId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data });
  }),
);
