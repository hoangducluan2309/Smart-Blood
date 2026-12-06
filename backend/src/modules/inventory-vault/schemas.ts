import { z } from 'zod';

export const bagIdParamSchema = z.object({
  id: z.string().uuid('Mã túi máu không hợp lệ'),
});

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid('Mã yêu cầu mở két không hợp lệ'),
});

export const fefoListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  nhomMau: z.enum(['A', 'B', 'AB', 'O']).optional(),
  rhFactor: z.enum(['+', '-']).optional(),
  expiryLevel: z.enum(['RED', 'YELLOW', 'GREEN']).optional(),
  search: z.string().trim().max(50).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const quarantineListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  nhomMau: z.enum(['A', 'B', 'AB', 'O']).optional(),
  rhFactor: z.enum(['+', '-']).optional(),
  search: z.string().trim().max(50).optional(),
});

export const recordLabResultSchema = z.object({
  ketQuaSangLoc: z.enum(['DAT', 'KHONG_DAT']),
  nhomMauChinhThuc: z.enum(['A', 'B', 'AB', 'O']),
  rhFactorChinhThuc: z.enum(['+', '-']),
  viTriKhoLanh: z.string().trim().max(100).optional(),
});

export const requestVaultUnlockSchema = z.object({
  donorId: z.string().uuid('donorId không hợp lệ'),
  maBenhAn: z.string().trim().min(2, 'Mã bệnh án tối thiểu 2 ký tự').max(50),
});

export const emergencyVaultUnlockSchema = requestVaultUnlockSchema.extend({
  openerName: z
    .string()
    .trim()
    .min(2, 'Họ tên người mở két tối thiểu 2 ký tự')
    .max(150, 'Họ tên người mở két tối đa 150 ký tự'),
  openerIdNumber: z
    .string()
    .trim()
    .min(2, 'Số ID người mở két tối thiểu 2 ký tự')
    .max(50, 'Số ID tối đa 50 ký tự'),
  reason: z
    .string()
    .trim()
    .min(5, 'Lý do mở két khẩn cấp tối thiểu 5 ký tự')
    .max(500, 'Lý do mở két tối đa 500 ký tự'),
  responsibilityConfirmed: z.boolean().refine((value) => value, {
    message: 'Bác sĩ phải xác nhận chịu trách nhiệm khi mở két khẩn cấp',
  }),
});

export const vaultOtpUnlockSchema = z.object({
  requestId: z.string().uuid('requestId không hợp lệ'),
  otp: z.string().trim().regex(/^[0-9]{6}$/, 'Mã OTP gồm đúng 6 chữ số'),
});

export const createManualBloodBagsSchema = z.object({
  nhomMau: z.enum(['A', 'B', 'AB', 'O']),
  rhFactor: z.enum(['+', '-']),
  theTich: z.union([z.literal(250), z.literal(350), z.literal(450)]),
  viTriKhoLanh: z.string().trim().max(100).optional(),
  trangThai: z.enum(['IN_STOCK', 'QUARANTINE']).optional().default('IN_STOCK'),
  nguonGoc: z.string().trim().max(300).optional(),
  quantity: z.coerce.number().int().min(1, 'Số lượng tối thiểu là 1').max(100, 'Số lượng tối đa mỗi lần là 100').optional().default(1),
});

export type FefoListQuery = z.infer<typeof fefoListQuerySchema>;
export type QuarantineListQuery = z.infer<typeof quarantineListQuerySchema>;
export type RecordLabResultInput = z.infer<typeof recordLabResultSchema>;
export type RequestVaultUnlockInput = z.infer<typeof requestVaultUnlockSchema>;
export type EmergencyVaultUnlockInput = z.infer<typeof emergencyVaultUnlockSchema>;
export type VaultOtpUnlockInput = z.infer<typeof vaultOtpUnlockSchema>;
export type CreateManualBloodBagsInput = z.infer<typeof createManualBloodBagsSchema>;
