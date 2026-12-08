import { Router } from 'express';

import { requireRole, verifyJwt } from '../../middleware/auth.js';
import { emergencyAlertLimiter } from '../../middleware/rate-limiter.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/async-handler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  dispatchBloodBagsSchema,
  dispatchIdParamSchema,
  dispatchSingleBloodBagSchema,
  emergencyAlertSchema,
  emergencyIdParamSchema,
  listDispatchesQuerySchema,
  respondEmergencySchema,
  updateDispatchSchema,
  verifyAndReceiveSchema,
  type DispatchBloodBagsInput,
  type DispatchSingleBloodBagInput,
  type EmergencyAlertInput,
  type ListDispatchesQuery,
  type RespondEmergencyInput,
  type UpdateDispatchInput,
  type VerifyAndReceiveInput,
} from './schemas.js';
import {
  acknowledgeEmergencyAlert,
  deleteBloodDispatch,
  dispatchBloodBagsFefo,
  dispatchSingleBloodBag,
  getBloodBagLookup,
  getHospitalInventoryOverview,
  listActiveBagsForUser,
  listAllHospitals,
  listDispatchesForUser,
  listEmergencyRequestsForUser,
  respondEmergencyRequest,
  triggerEmergencyAlert,
  updateBloodDispatch,
  verifyAndReceiveBloodBag,
} from './service.js';

export const hospitalRouter = Router();
export const emergencyRouter = Router();

hospitalRouter.get(
  '/hospitals',
  verifyJwt,
  asyncHandler(async (_req, res) => {
    const data = await listAllHospitals();
    sendSuccess({ res, data });
  }),
);

emergencyRouter.post(
  '/:id/acknowledge',
  verifyJwt,
  requireRole('RED_CROSS_STAFF', 'ADMIN', 'HOSPITAL_STAFF'),
  validateParams(emergencyIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await acknowledgeEmergencyAlert({
      emergencyId: String(req.params.id),
      staffUserId: req.user!.userId,
      user: req.user!,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Đã xác nhận tiếp nhận lệnh cấp cứu' });
  }),
);

emergencyRouter.post(
  '/:id/respond',
  verifyJwt,
  requireRole('RED_CROSS_STAFF', 'ADMIN'),
  validateParams(emergencyIdParamSchema),
  validateBody(respondEmergencySchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RespondEmergencyInput;
    const data = await respondEmergencyRequest({
      emergencyId: String(req.params.id),
      staffUserId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message:
        input.stockStatus === 'CON_MAU'
          ? 'Đã phản hồi CÒN MÁU về cho bệnh viện'
          : 'Đã phản hồi HẾT MÁU về cho bệnh viện',
    });
  }),
);

hospitalRouter.get(
  '/inventory-overview',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'ADMIN'),
  asyncHandler(async (_req, res) => {
    const data = await getHospitalInventoryOverview();
    sendSuccess({ res, data });
  }),
);

hospitalRouter.post(
  '/emergency-alert',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'ADMIN'),
  emergencyAlertLimiter,
  validateBody(emergencyAlertSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as EmergencyAlertInput;
    const data = await triggerEmergencyAlert({
      requesterUserId: req.user!.userId,
      user: req.user!,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, statusCode: 201, message: 'Đã phát lệnh báo động đỏ cấp cứu' });
  }),
);

hospitalRouter.get(
  '/emergency-requests',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const data = await listEmergencyRequestsForUser(req.user!);
    sendSuccess({ res, data });
  }),
);

hospitalRouter.post(
  '/emergency/:id/acknowledge',
  verifyJwt,
  requireRole('RED_CROSS_STAFF', 'ADMIN', 'HOSPITAL_STAFF'),
  validateParams(emergencyIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await acknowledgeEmergencyAlert({
      emergencyId: String(req.params.id),
      staffUserId: req.user!.userId,
      user: req.user!,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Đã xác nhận tiếp nhận lệnh cấp cứu' });
  }),
);

hospitalRouter.post(
  '/emergency/:id/respond',
  verifyJwt,
  requireRole('RED_CROSS_STAFF', 'ADMIN'),
  validateParams(emergencyIdParamSchema),
  validateBody(respondEmergencySchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RespondEmergencyInput;
    const data = await respondEmergencyRequest({
      emergencyId: String(req.params.id),
      staffUserId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message:
        input.stockStatus === 'CON_MAU'
          ? 'Đã phản hồi CÒN MÁU về cho bệnh viện'
          : 'Đã phản hồi HẾT MÁU về cho bệnh viện',
    });
  }),
);

hospitalRouter.post(
  '/dispatch',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateBody(dispatchBloodBagsSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as DispatchBloodBagsInput;
    const data = await dispatchBloodBagsFefo({
      input,
      dispatchedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, statusCode: 201, message: 'Xuất kho FEFO thành công' });
  }),
);

hospitalRouter.post(
  '/dispatch-bag',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF'),
  validateBody(dispatchSingleBloodBagSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as DispatchSingleBloodBagInput;
    const data = await dispatchSingleBloodBag({
      input,
      dispatchedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, statusCode: 201, message: 'Xuất kho điều phối túi máu thành công' });
  }),
);

hospitalRouter.get(
  '/dispatches',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'),
  validateQuery(listDispatchesQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as ListDispatchesQuery;
    const result = await listDispatchesForUser({ user: req.user!, query });
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

hospitalRouter.put(
  '/dispatches/:id',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(dispatchIdParamSchema),
  validateBody(updateDispatchSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as UpdateDispatchInput;
    const data = await updateBloodDispatch({
      dispatchId: String(req.params.id),
      input,
      updatedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Đã cập nhật thông tin chuyến điều phối và đồng bộ kho máu' });
  }),
);

hospitalRouter.delete(
  '/dispatches/:id',
  verifyJwt,
  requireRole('ADMIN', 'RED_CROSS_STAFF'),
  validateParams(dispatchIdParamSchema),
  asyncHandler(async (req, res) => {
    const data = await deleteBloodDispatch({
      dispatchId: String(req.params.id),
      deletedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message: `Đã xóa chuyến điều phối và hoàn trả ${data.releasedBags.length} túi máu về kho`,
    });
  }),
);

hospitalRouter.post(
  '/verify-and-receive',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'ADMIN'),
  validateBody(verifyAndReceiveSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as VerifyAndReceiveInput;
    const data = await verifyAndReceiveBloodBag({
      input,
      receiverUserId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message: 'Xác nhận nhập kho bệnh viện thành công và đã gửi lời cảm ơn người hiến',
    });
  }),
);

hospitalRouter.get(
  '/blood-bag/lookup/:code',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  asyncHandler(async (req, res) => {
    const data = await getBloodBagLookup(String(req.params.code));
    sendSuccess({ res, data });
  }),
);

hospitalRouter.get(
  '/blood-bags/active',
  verifyJwt,
  requireRole('ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'),
  asyncHandler(async (req, res) => {
    const data = await listActiveBagsForUser(req.user!);
    sendSuccess({ res, data });
  }),
);
