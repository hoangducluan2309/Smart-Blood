import { Router } from 'express';

import { requireRole, verifyJwt } from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rate-limiter.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { asyncHandler } from '../../shared/async-handler.js';
import { sendSuccess } from '../../shared/response.js';
import {
  adminCreateUserSchema,
  adminUpdateUserRoleSchema,
  adminUpdateUserStatusSchema,
  adminUserIdParamSchema,
  adminUserListQuerySchema,
  changePasswordSchema,
  forgotPasswordSchema,
  donorScheduleRegistrationSchema,
  historyIdParamSchema,
  historyListQuerySchema,
  loginSchema,
  registerDonorSchema,
  resetPasswordSchema,
  updateDonorProfileSchema,
  verifyEmailOtpSchema,
  type AdminCreateUserInput,
  type AdminUpdateUserRoleInput,
  type AdminUpdateUserStatusInput,
  type AdminUserListQuery,
  type ChangePasswordInput,
  type DonorScheduleRegistrationInput,
  type ForgotPasswordInput,
  type HistoryListQuery,
  type LoginInput,
  type RegisterDonorInput,
  type ResetPasswordInput,
  type UpdateDonorProfileInput,
  type VerifyEmailOtpInput,
} from './schemas.js';
import {
  changeAccountPassword,
  createAdminUser,
  generateDonorCertificatePdf,
  getAdminUserStats,
  getDonorDonationHistory,
  getDonorRegistrations,
  getUserProfile,
  listUsersForAdmin,
  loginAccount,
  registerDonorAccount,
  registerDonorSchedule,
  requestForgotPasswordOtp,
  resetPasswordWithOtp,
  updateAdminUserRole,
  updateAdminUserStatus,
  updateDonorProfile,
  verifyDonorEmailOtp,
} from './service.js';

export const authRouter = Router();
export const donorPortalRouter = Router();
export const adminUsersRouter = Router();

authRouter.post(
  '/register-donor',
  authRateLimiter,
  validateBody(registerDonorSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as RegisterDonorInput;
    const data = await registerDonorAccount({ input, ip: req.ip ?? null });
    sendSuccess({
      res,
      data,
      statusCode: 201,
      message: 'Đăng ký tài khoản thành công',
    });
  }),
);

authRouter.post(
  '/verify-email-otp',
  authRateLimiter,
  validateBody(verifyEmailOtpSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as VerifyEmailOtpInput;
    const data = await verifyDonorEmailOtp({ input, ip: req.ip ?? null });
    sendSuccess({ res, data, message: 'Xác minh tài khoản thành công' });
  }),
);

authRouter.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as LoginInput;
    const data = await loginAccount(input, req.ip ?? null);
    sendSuccess({ res, data, message: 'Đăng nhập thành công' });
  }),
);

authRouter.post(
  '/forgot-password',
  authRateLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as ForgotPasswordInput;
    await requestForgotPasswordOtp(input);
    sendSuccess({
      res,
      data: { sent: true },
      message: 'Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi.',
    });
  }),
);

authRouter.post(
  '/reset-password',
  authRateLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as ResetPasswordInput;
    await resetPasswordWithOtp({ input, ip: req.ip ?? null });
    sendSuccess({ res, data: { updated: true }, message: 'Đổi mật khẩu thành công' });
  }),
);

authRouter.post(
  '/change-password',
  verifyJwt,
  validateBody(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as ChangePasswordInput;
    const data = await changeAccountPassword({
      userId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({ res, data, message: 'Đổi mật khẩu thành công' });
  }),
);

authRouter.get(
  '/me',
  verifyJwt,
  asyncHandler(async (req, res) => {
    const profile = await getUserProfile(req.user!);
    sendSuccess({
      res,
      data: profile,
      message: 'Lấy thông tin tài khoản thành công',
    });
  }),
);

donorPortalRouter.get(
  '/profile',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  asyncHandler(async (req, res) => {
    const profile = await getUserProfile(req.user!);
    sendSuccess({
      res,
      data: profile.profile,
      message: 'Lấy thông tin cá nhân người hiến máu thành công',
    });
  }),
);

donorPortalRouter.patch(
  '/profile',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  validateBody(updateDonorProfileSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as UpdateDonorProfileInput;
    const updated = await updateDonorProfile({
      userId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data: updated.profile,
      message: 'Cập nhật thông tin cá nhân thành công',
    });
  }),
);

donorPortalRouter.get(
  '/history',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  validateQuery(historyListQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as HistoryListQuery;
    const result = await getDonorDonationHistory({
      userId: req.user!.userId,
      query,
    });
    sendSuccess({
      res,
      data: { summary: result.summary, items: result.items },
      pagination: result.pagination,
    });
  }),
);

donorPortalRouter.get(
  '/certificate/:historyId/download',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  validateParams(historyIdParamSchema),
  asyncHandler(async (req, res) => {
    const pdf = await generateDonorCertificatePdf({
      historyId: String(req.params.historyId),
      userId: req.user!.userId,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
    res.status(200).send(pdf.buffer);
  }),
);

donorPortalRouter.get(
  '/my-registrations',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  asyncHandler(async (req, res) => {
    const data = await getDonorRegistrations(req.user!.userId);
    sendSuccess({ res, data });
  }),
);

donorPortalRouter.post(
  '/register-schedule',
  verifyJwt,
  requireRole('REGISTERED_DONOR'),
  validateBody(donorScheduleRegistrationSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as DonorScheduleRegistrationInput;
    const data = await registerDonorSchedule({
      userId: req.user!.userId,
      eventId: input.eventId,
      luongMauDangKy: input.luongMauDangKy,
      khaiBaoSucKhoe: input.khaiBaoSucKhoe,
    });
    sendSuccess({
      res,
      data,
      statusCode: 201,
      message: 'Đăng ký lịch hiến máu thành công! Lịch hẹn đang chờ Hội Chữ Thập Đỏ phê duyệt.',
    });
  }),
);

adminUsersRouter.use(verifyJwt, requireRole('ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'));

adminUsersRouter.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const data = await getAdminUserStats();
    sendSuccess({ res, data });
  }),
);

adminUsersRouter.get(
  '/',
  validateQuery(adminUserListQuerySchema),
  asyncHandler(async (req, res) => {
    const query = req.query as unknown as AdminUserListQuery;
    const result = await listUsersForAdmin(query);
    sendSuccess({
      res,
      data: { items: result.items },
      pagination: result.pagination,
    });
  }),
);

adminUsersRouter.post(
  '/',
  requireRole('ADMIN'),
  validateBody(adminCreateUserSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as AdminCreateUserInput;
    const data = await createAdminUser({
      adminId: req.user!.userId,
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      statusCode: 201,
      message: 'Tạo tài khoản người dùng thành công',
    });
  }),
);

adminUsersRouter.patch(
  '/:userId/status',
  requireRole('ADMIN'),
  validateParams(adminUserIdParamSchema),
  validateBody(adminUpdateUserStatusSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as AdminUpdateUserStatusInput;
    const data = await updateAdminUserStatus({
      adminId: req.user!.userId,
      targetUserId: String(req.params.userId),
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message:
        input.trangThai === 'ACTIVE'
          ? 'Đã mở khóa tài khoản thành công'
          : 'Đã khóa tài khoản thành công',
    });
  }),
);

adminUsersRouter.patch(
  '/:userId/role',
  requireRole('ADMIN'),
  validateParams(adminUserIdParamSchema),
  validateBody(adminUpdateUserRoleSchema),
  asyncHandler(async (req, res) => {
    const input = req.body as AdminUpdateUserRoleInput;
    const data = await updateAdminUserRole({
      adminId: req.user!.userId,
      targetUserId: String(req.params.userId),
      input,
      ip: req.ip ?? null,
    });
    sendSuccess({
      res,
      data,
      message: 'Cập nhật vai trò tài khoản thành công',
    });
  }),
);
