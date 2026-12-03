import { Router } from 'express';

import { requireRole, verifyJwt } from '../../middleware/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/async-handler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  bagQrQuerySchema,
  clinicalExamSchema,
  collectBloodBagSchema,
  editMedicalRecordSchema,
  eventQueueParamSchema,
  queueListQuerySchema,
  quickVolumeSchema,
  rapidTestSchema,
  type BagQrQuery,
  type ClinicalExamInput,
  type CollectBloodBagInput,
  type EditMedicalRecordInput,
  type QueueListQuery,
  type QuickVolumeInput,
  type RapidTestInput,
} from './schemas.js';
import {
  collectBloodBag,
  generateBagReceiveQr,
  getMedicalQueue,
  quickUpdateVolume,
  submitClinicalExam,
  submitRapidTest,
  updateMedicalRecord,
} from './service.js';

export const medicalWorkflowRouter = Router();

medicalWorkflowRouter.get(
  '/queue/:eventId',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateParams(eventQueueParamSchema),
  validateQuery(queueListQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as QueueListQuery;
    const result = await getMedicalQueue({
      eventId: String(req.params.eventId),
      query,
    });
    sendSuccess({ res, data: result.items, pagination: result.pagination });
  }),
);

medicalWorkflowRouter.post(
  '/exam/clinical',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateBody(clinicalExamSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as ClinicalExamInput;
    const data = await submitClinicalExam({
      input,
      bacSiId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Ghi nhận khám lâm sàng thành công' });
  }),
);

medicalWorkflowRouter.post(
  '/exam/rapid-test',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateBody(rapidTestSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RapidTestInput;
    const data = await submitRapidTest({
      input,
      kyThuatVienId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Ghi nhận xét nghiệm nhanh thành công' });
  }),
);

medicalWorkflowRouter.post(
  '/blood-bag/collect',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateBody(collectBloodBagSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as CollectBloodBagInput;
    const data = await collectBloodBag({
      input,
      collectedBy: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      statusCode: 201,
      message: 'Đã lấy máu và đưa túi vào kho cách ly (QUARANTINE)',
    });
  }),
);

medicalWorkflowRouter.put(
  '/exam/edit',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateBody(editMedicalRecordSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as EditMedicalRecordInput;
    const data = await updateMedicalRecord({
      input,
      actorId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Cập nhật thông tin y tế thành công' });
  }),
);

medicalWorkflowRouter.get(
  '/bag-qr',
  validateQuery(bagQrQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as BagQrQuery;
    const { data, contentType } = await generateBagReceiveQr({
      code: query.code,
      baseUrl: query.baseUrl,
      format: query.format,
    });
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(data);
  }),
);

medicalWorkflowRouter.patch(
  '/quick-volume/:checkInId',
  verifyJwt,
  requireRole('HOSPITAL_STAFF', 'RED_CROSS_STAFF', 'ADMIN'),
  validateBody(quickVolumeSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as QuickVolumeInput;
    const data = await quickUpdateVolume({
      checkInId: String(req.params.checkInId),
      theTich: input.theTich,
      actorId: req.user!.userId,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: `Đã cập nhật lượng máu thành ${input.theTich} ml` });
  }),
);
