import { z } from 'zod';

export const eventIdParamSchema = z.object({
  id: z.string().uuid('Mã sự kiện không hợp lệ'),
});

export const createEventSchema = z.object({
  tenSuKien: z.string().trim().min(3, 'Tên sự kiện tối thiểu 3 ký tự').max(200),
  diaDiem: z.string().trim().min(3, 'Địa điểm tối thiểu 3 ký tự').max(200),
  diaChiChiTiet: z.string().trim().max(300).optional(),
  ngayToChuc: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày tổ chức theo định dạng YYYY-MM-DD'),
  gioBatDau: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Giờ bắt đầu theo định dạng HH:mm'),
  gioKetThuc: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Giờ kết thúc theo định dạng HH:mm'),
  chiTieuSoLuong: z.coerce.number().int().positive('Chỉ tiêu phải lớn hơn 0'),
  ghiChu: z.string().trim().max(500).optional(),
});

export const listEventsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  trangThai: z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED']).optional(),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  sortBy: z.enum(['createdAt', 'ngayToChuc']).default('createdAt'),
});

export const updateEventStatusSchema = z.object({
  trangThai: z.enum(['UPCOMING', 'ACTIVE', 'COMPLETED', 'CANCELLED']),
});

export const qrDownloadQuerySchema = z.object({
  format: z.enum(['png', 'svg', 'pdf']).default('png'),
  baseUrl: z.string().optional(),
});

export const listApprovalsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  eventId: z.string().uuid().optional(),
  trangThaiDuyet: z.enum(['ALL', 'CHO_DUYET', 'DA_DUYET', 'TU_CHOI']).default('ALL'),
  search: z.string().trim().optional(),
});

export const updateApprovalSchema = z.object({
  trangThaiDuyet: z.enum(['DA_DUYET', 'TU_CHOI']),
  ghiChuDuyet: z.string().trim().max(255).optional(),
});

export const bulkApproveSchema = z.object({
  checkInIds: z.array(z.string().uuid()).optional(),
  eventId: z.string().uuid().optional(),
});

export const updateEventSchema = createEventSchema;

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type ListEventsQuery = z.infer<typeof listEventsQuerySchema>;
export type UpdateEventStatusInput = z.infer<typeof updateEventStatusSchema>;
export type QrDownloadQuery = z.infer<typeof qrDownloadQuerySchema>;
export type ListApprovalsQuery = z.infer<typeof listApprovalsQuerySchema>;
export type UpdateApprovalInput = z.infer<typeof updateApprovalSchema>;
export type BulkApproveInput = z.infer<typeof bulkApproveSchema>;
