import { z } from 'zod';

export const emergencyIdParamSchema = z.object({
  id: z.string().uuid('Mã lệnh cấp cứu không hợp lệ'),
});

export const respondEmergencySchema = z.object({
  stockStatus: z.enum(['CON_MAU', 'HET_MAU']),
  note: z.string().trim().max(500, 'Ghi chú phản hồi tối đa 500 ký tự').optional(),
});

export const emergencyAlertSchema = z.object({
  hospitalId: z.string().uuid('hospitalId không hợp lệ').optional(),
  bloodType: z.enum(['A', 'B', 'AB', 'O']),
  rhFactor: z.enum(['+', '-']),
  unitsNeeded: z.coerce.number().int().min(1).max(50),
  urgencyLevel: z.enum(['NGUY_CAP', 'RAT_KHAN']),
  patientCaseId: z.string().trim().min(2, 'Mã bệnh án tối thiểu 2 ký tự').max(50),
});

export const dispatchIdParamSchema = z.object({
  id: z.string().uuid('Mã chuyến điều phối không hợp lệ'),
});

export const dispatchBloodItemSchema = z.object({
  bloodType: z.enum(['A', 'B', 'AB', 'O']),
  rhFactor: z.enum(['+', '-']),
  unitsNeeded: z.coerce.number().int().min(1).max(50),
});

export const dispatchBloodBagsSchema = z
  .object({
    hospitalId: z.string().uuid('hospitalId không hợp lệ'),
    bloodType: z.enum(['A', 'B', 'AB', 'O']).optional(),
    rhFactor: z.enum(['+', '-']).optional(),
    unitsNeeded: z.coerce.number().int().min(1).max(50).optional(),
    items: z.array(dispatchBloodItemSchema).min(1).max(16).optional(),
    bienSoXe: z.string().trim().min(4, 'Biển số xe không hợp lệ').max(20),
    taiXeHotline: z.string().trim().regex(/^[0-9]{9,15}$/, 'Số điện thoại tài xế không hợp lệ'),
    emergencyRequestId: z.string().uuid().optional(),
  })
  .refine(
    (data) =>
      (Array.isArray(data.items) && data.items.length > 0) ||
      (Boolean(data.bloodType) && Boolean(data.rhFactor) && Number(data.unitsNeeded) >= 1),
    { message: 'Vui lòng chọn ít nhất một mục máu cần điều phối' },
  );

export const updateDispatchSchema = z.object({
  hospitalId: z.string().uuid('hospitalId không hợp lệ'),
  bienSoXe: z.string().trim().min(4, 'Biển số xe không hợp lệ').max(20),
  taiXeHotline: z.string().trim().regex(/^[0-9]{9,15}$/, 'Số điện thoại tài xế không hợp lệ'),
  items: z.array(dispatchBloodItemSchema).min(1).max(16).optional(),
});

export const dispatchSingleBloodBagSchema = z
  .object({
    bagId: z.string().uuid('bagId không hợp lệ'),
    hospitalId: z.string().uuid('hospitalId không hợp lệ').nullable().optional(),
    destinationName: z
      .string()
      .trim()
      .min(2, 'Nơi xuất đi tối thiểu 2 ký tự')
      .max(250)
      .nullable()
      .optional(),
    bienSoXe: z.string().trim().max(20).nullable().optional(),
    taiXeHotline: z.string().trim().max(15).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.hospitalId && !data.destinationName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Vui lòng chọn bệnh viện hoặc nhập nơi xuất đi',
      });
    }
    if (data.hospitalId) {
      if (!data.bienSoXe || data.bienSoXe.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bienSoXe'],
          message: 'Biển số xe không hợp lệ',
        });
      }
      if (!data.taiXeHotline || !/^[0-9]{9,15}$/.test(data.taiXeHotline.trim())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['taiXeHotline'],
          message: 'Số điện thoại tài xế không hợp lệ',
        });
      }
    }
  });

export const verifyAndReceiveSchema = z.object({
  bagCode: z.string().trim().min(5, 'Mã túi máu không hợp lệ').max(60),
  temperatureRecorded: z.coerce.number().min(-40).max(40),
  nhomMauXacNhan: z.enum(['A', 'B', 'AB', 'O']).optional(),
  rhFactorXacNhan: z.enum(['+', '-']).optional(),
});

export const listDispatchesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  trangThaiGiao: z.enum(['IN_TRANSIT', 'PARTIAL_RECEIVED', 'DELIVERED']).optional(),
});

export type EmergencyAlertInput = z.infer<typeof emergencyAlertSchema>;
export type RespondEmergencyInput = z.infer<typeof respondEmergencySchema>;
export type DispatchBloodItemInput = z.infer<typeof dispatchBloodItemSchema>;
export type DispatchBloodBagsInput = z.infer<typeof dispatchBloodBagsSchema>;
export type UpdateDispatchInput = z.infer<typeof updateDispatchSchema>;
export type DispatchSingleBloodBagInput = z.infer<typeof dispatchSingleBloodBagSchema>;
export type VerifyAndReceiveInput = z.infer<typeof verifyAndReceiveSchema>;
export type ListDispatchesQuery = z.infer<typeof listDispatchesQuerySchema>;
