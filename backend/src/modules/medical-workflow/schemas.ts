import { z } from 'zod';

export const eventQueueParamSchema = z.object({
  eventId: z.string().uuid('eventId không hợp lệ'),
});

export const queueListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('50'),
  buocHienTai: z
    .enum(['CHO_KHAM', 'CHO_XET_NGHIEM', 'CHO_LAY_MAU', 'HOAN_THANH', 'TAM_HOAN'])
    .optional(),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const clinicalExamSchema = z.object({
  checkInId: z.string().uuid('checkInId không hợp lệ'),
  huyetApTamThu: z.coerce.number().int().min(50).max(260),
  huyetApTamTruong: z.coerce.number().int().min(30).max(160),
  nhipTim: z.coerce.number().int().min(30).max(220),
  canNang: z.coerce.number().min(20).max(250),
  theTichDuocPhep: z.union([z.literal(250), z.literal(350), z.literal(450)]).nullable().optional(),
  ketLuan: z.enum(['DAT', 'TAM_HOAN']),
  lyDo: z.string().trim().max(500).optional(),
  tenBacSiKham: z.string().trim().max(150).optional(),
});

export const rapidTestSchema = z.object({
  checkInId: z.string().uuid('checkInId không hợp lệ'),
  hemoglobin: z.coerce.number().min(4).max(25),
  testHbsAg: z.enum(['AM_TINH', 'DUONG_TINH']),
  testHCV: z.enum(['AM_TINH', 'DUONG_TINH']),
  testHIV: z.enum(['AM_TINH', 'DUONG_TINH']),
  nhomMauXacNhan: z.enum(['A', 'B', 'AB', 'O']),
  rhFactor: z.enum(['+', '-']),
});

export const collectBloodBagSchema = z.object({
  checkInId: z.string().uuid('checkInId không hợp lệ'),
  theTichThucTe: z.union([z.literal(250), z.literal(350), z.literal(450)]),
  viTriKhoLanhTamThoi: z.string().trim().max(100).optional(),
});

export const editMedicalRecordSchema = z.object({
  checkInId: z.string().uuid('checkInId không hợp lệ'),
  huyetApTamThu: z.coerce.number().int().min(50).max(260).optional(),
  huyetApTamTruong: z.coerce.number().int().min(30).max(160).optional(),
  nhipTim: z.coerce.number().int().min(30).max(220).optional(),
  canNang: z.coerce.number().min(20).max(250).optional(),
  theTichDuocPhep: z.union([z.literal(250), z.literal(350), z.literal(450)]).nullable().optional(),
  ketLuan: z.enum(['DAT', 'TAM_HOAN']).optional(),
  lyDo: z.string().trim().max(500).optional(),
  hemoglobin: z.coerce.number().min(4).max(25).optional(),
  testHbsAg: z.enum(['AM_TINH', 'DUONG_TINH']).optional(),
  testHCV: z.enum(['AM_TINH', 'DUONG_TINH']).optional(),
  testHIV: z.enum(['AM_TINH', 'DUONG_TINH']).optional(),
  nhomMauXacNhan: z.enum(['A', 'B', 'AB', 'O']).optional(),
  rhFactor: z.enum(['+', '-']).optional(),
  buocHienTai: z.enum(['CHO_KHAM', 'CHO_XET_NGHIEM', 'CHO_LAY_MAU', 'HOAN_THANH', 'TAM_HOAN']).optional(),
  luongMauDangKy: z.union([z.literal(250), z.literal(350), z.literal(450)]).optional(),
  tenBacSiKham: z.string().trim().max(150).optional(),
});

export const quickVolumeSchema = z.object({
  theTich: z.union([z.literal(250), z.literal(350), z.literal(450)]),
});

export const bagQrQuerySchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, 'Mã túi máu không hợp lệ')
    .max(120, 'Mã túi máu quá dài')
    .regex(/^[A-Za-z0-9-]+$/, 'Mã túi máu chỉ được chứa chữ, số và dấu gạch ngang'),
  baseUrl: z.string().url('baseUrl không hợp lệ').optional(),
  format: z.enum(['svg', 'png']).default('svg'),
});

export type QueueListQuery = z.infer<typeof queueListQuerySchema>;
export type ClinicalExamInput = z.infer<typeof clinicalExamSchema>;
export type RapidTestInput = z.infer<typeof rapidTestSchema>;
export type CollectBloodBagInput = z.infer<typeof collectBloodBagSchema>;
export type EditMedicalRecordInput = z.infer<typeof editMedicalRecordSchema>;
export type QuickVolumeInput = z.infer<typeof quickVolumeSchema>;
export type BagQrQuery = z.infer<typeof bagQrQuerySchema>;
