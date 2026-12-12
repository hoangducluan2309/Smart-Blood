import { z } from 'zod';

export const historyIdParamSchema = z.object({
  historyId: z.string().uuid('Mã lịch sử hiến máu không hợp lệ'),
});

export const registerDonorSchema = z.object({
  cccd: z.string().trim().regex(/^[0-9]{12}$/, 'CCCD phải gồm đúng 12 chữ số'),
  ngaySinh: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh theo định dạng YYYY-MM-DD'),
  email: z
    .union([z.literal(''), z.string().trim().email('Email không hợp lệ').max(255)])
    .optional()
    .transform((val) => {
      const trimmed = (val ?? '').trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }),
  matKhau: z.string().min(8, 'Mật khẩu tối thiểu 8 ký tự').max(128),
  hoTen: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(150).optional(),
  gioiTinh: z.enum(['NAM', 'NU', 'KHAC']).optional(),
  soDienThoai: z
    .string()
    .trim()
    .regex(/^0[0-9]{9}$/, 'Số điện thoại phải gồm đúng 10 chữ số (bắt đầu bằng số 0)')
    .optional(),
  diaChi: z.string().trim().max(255).optional(),
  nhomMau: z.enum(['A', 'B', 'AB', 'O']).optional(),
  rhFactor: z.enum(['+', '-']).optional(),
});

const AVATAR_DATA_URL_REGEX = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const HTTP_URL_REGEX = /^https?:\/\/[^\s]+$/i;

export const updateDonorProfileSchema = z.object({
  hoTen: z.string().trim().min(2, 'Họ tên tối thiểu 2 ký tự').max(150).optional(),
  soDienThoai: z
    .string()
    .trim()
    .regex(/^0[0-9]{9}$/, 'Số điện thoại phải gồm đúng 10 chữ số (bắt đầu bằng số 0)')
    .optional(),
  diaChi: z.string().trim().min(5, 'Địa chỉ tối thiểu 5 ký tự').max(255).optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500_000, 'Ảnh đại diện vượt quá dung lượng cho phép')
    .refine(
      (val) => AVATAR_DATA_URL_REGEX.test(val) || HTTP_URL_REGEX.test(val),
      'Ảnh đại diện phải là định dạng PNG/JPEG/WEBP hoặc đường dẫn hợp lệ',
    )
    .nullable()
    .optional(),
});

export const changePasswordSchema = z
  .object({
    matKhauHienTai: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại').max(128),
    matKhauMoi: z.string().min(8, 'Mật khẩu mới tối thiểu 8 ký tự').max(128),
    xacNhanMatKhauMoi: z.string().min(8, 'Xác nhận mật khẩu tối thiểu 8 ký tự').max(128),
  })
  .refine((data) => data.matKhauMoi === data.xacNhanMatKhauMoi, {
    message: 'Xác nhận mật khẩu mới không khớp',
    path: ['xacNhanMatKhauMoi'],
  });

export const verifyEmailOtpSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ'),
  cccd: z.string().trim().regex(/^[0-9]{12}$/, 'CCCD phải gồm đúng 12 chữ số'),
  ngaySinh: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày sinh theo định dạng YYYY-MM-DD'),
  otp: z.string().trim().regex(/^[0-9]{6}$/, 'Mã OTP gồm đúng 6 chữ số'),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Vui lòng nhập email hoặc số CCCD').max(255),
  matKhau: z.string().min(1, 'Vui lòng nhập mật khẩu').max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').max(255),
});

export const resetPasswordSchema = z.object({
  email: z.string().trim().email('Email không hợp lệ').max(255),
  otp: z.string().trim().regex(/^[0-9]{6}$/, 'Mã OTP gồm đúng 6 chữ số'),
  matKhauMoi: z.string().min(8, 'Mật khẩu mới tối thiểu 8 ký tự').max(128),
});

export const historyListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const donorScheduleRegistrationSchema = z.object({
  eventId: z.string().uuid('Mã sự kiện không hợp lệ'),
  luongMauDangKy: z.union([z.literal(250), z.literal(350), z.literal(450)]).default(350),
  khaiBaoSucKhoe: z.string().trim().max(1000).optional(),
});
export type DonorScheduleRegistrationInput = z.infer<typeof donorScheduleRegistrationSchema>;

export const adminUserIdParamSchema = z.object({
  userId: z.string().uuid('Mã tài khoản không hợp lệ'),
});

export const adminUserListQuerySchema = z.object({
  vaiTro: z
    .enum(['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF', 'REGISTERED_DONOR'])
    .optional(),
  trangThai: z.enum(['PENDING_VERIFY', 'ACTIVE', 'LOCKED']).optional(),
  laNguoiPheDuyet: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((val) => (typeof val === 'string' ? val === 'true' : val))
    .optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.enum(['10', '20', '50', 'all']).default('20'),
});

export const adminUpdateUserStatusSchema = z.object({
  trangThai: z.enum(['ACTIVE', 'LOCKED']),
});

export const adminCreateUserSchema = z
  .object({
    email: z.string().trim().email('Email không đúng định dạng').max(255),
    matKhau: z.string().min(8, 'Mật khẩu phải có ít nhất 8 ký tự').max(128),
    vaiTro: z.enum(['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF', 'REGISTERED_DONOR']),
    hospitalId: z.string().uuid('Mã bệnh viện không hợp lệ').nullable().optional(),
    laNguoiPheDuyet: z.boolean().default(false),
  })
  .refine(
    (data) => {
      if (data.vaiTro === 'HOSPITAL_STAFF' && !data.hospitalId) {
        return false;
      }
      return true;
    },
    {
      message: 'Tài khoản nhân viên bệnh viện phải được gán vào một bệnh viện cụ thể',
      path: ['hospitalId'],
    },
  );

export const adminUpdateUserRoleSchema = z
  .object({
    vaiTro: z.enum(['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF', 'REGISTERED_DONOR']),
    hospitalId: z.string().uuid('Mã bệnh viện không hợp lệ').nullable().optional(),
    laNguoiPheDuyet: z.boolean().default(false),
  })
  .refine(
    (data) => {
      if (data.vaiTro === 'HOSPITAL_STAFF' && !data.hospitalId) {
        return false;
      }
      return true;
    },
    {
      message: 'Tài khoản nhân viên bệnh viện phải được gán vào một bệnh viện cụ thể',
      path: ['hospitalId'],
    },
  );

export type RegisterDonorInput = z.infer<typeof registerDonorSchema>;
export type VerifyEmailOtpInput = z.infer<typeof verifyEmailOtpSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type UpdateDonorProfileInput = z.infer<typeof updateDonorProfileSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type HistoryListQuery = z.infer<typeof historyListQuerySchema>;
export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
export type AdminUpdateUserStatusInput = z.infer<typeof adminUpdateUserStatusSchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type AdminUpdateUserRoleInput = z.infer<typeof adminUpdateUserRoleSchema>;
