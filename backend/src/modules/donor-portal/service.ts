import crypto from 'node:crypto';
import fs from 'node:fs';
import bcrypt from 'bcrypt';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

import { MEDICAL_THRESHOLDS } from '../../config/medical-thresholds.js';
import { signAccessToken } from '../../middleware/auth.js';
import { AppError } from '../../shared/app-error.js';
import { logger } from '../../shared/logger.js';
import { buildOtpEmailHtml, sendEmail } from '../../shared/mailer.js';
import { memoryStore, TTL_POLICIES } from '../../shared/memory-store.js';
import { buildPaginationMeta } from '../../shared/pagination.js';
import {
  normalizePdfText,
  registerVietnameseFonts,
  resolveBackendAssetPath,
} from '../../shared/pdf-fonts.js';
import { resolveClientBaseUrl } from '../event-qr/service.js';
import { decryptVaultField } from '../../shared/vault-crypto.js';
import type {
  AuthUser,
  DonorProfile,
  HospitalProfile,
  UserProfileResponse,
} from '../../types/domain.js';
import { findRareVaultByDonorId } from '../inventory-vault/repository.js';
import { sealRareBloodContactValues } from '../inventory-vault/service.js';
import {
  callActivateDonorAccount,
  callAdminCreateUser,
  callAdminUpdateUserRole,
  callAdminUpdateUserStatus,
  callRecordAuthAudit,
  callRegisterDonorAccount,
  callUpdateDonorProfile,
  callUpdateUserPassword,
  findDonorCertificateRecord,
  findUserByEmail,
  findUserByEmailOrCccd,
  findUserById,
  insertDonorScheduleRegistration,
  queryAdminUsers,
  queryAdminUserStats,
  queryDonorHistory,
  queryMyRegistrations,
  queryUserProfile,
  type CertificateRow,
  type RawUserProfileRow,
  type UserAuthRow,
} from './repository.js';
import type {
  AdminCreateUserInput,
  AdminUpdateUserRoleInput,
  AdminUpdateUserStatusInput,
  AdminUserListQuery,
  ChangePasswordInput,
  ForgotPasswordInput,
  HistoryListQuery,
  LoginInput,
  RegisterDonorInput,
  ResetPasswordInput,
  UpdateDonorProfileInput,
  VerifyEmailOtpInput,
} from './schemas.js';

const BCRYPT_SALT_ROUNDS = 10;

interface EmailOtpState {
  otp: string;
  userId: string;
  attempts: number;
}

interface LoginLockState {
  failures: number;
  lockLevel: number;
  lockedUntilMs: number;
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function recordInvalidOtpAttempt(key: string, state: EmailOtpState): never {
  const nextAttempts = state.attempts + 1;
  if (nextAttempts >= TTL_POLICIES.EMAIL_OTP_MAX_ATTEMPTS) {
    memoryStore.delete(key);
  } else {
    memoryStore.set<EmailOtpState>(key, {
      value: { ...state, attempts: nextAttempts },
      ttlSeconds: TTL_POLICIES.EMAIL_OTP_SECONDS,
    });
  }
  throw new AppError({ message: 'Mã OTP không chính xác.', statusCode: 400, code: 'INVALID_OTP' });
}

function consumeOtpCode(options: {
  key: string;
  otp: string;
  expiredMessage: string;
}): EmailOtpState {
  const state = memoryStore.get<EmailOtpState>(options.key);
  if (!state) {
    throw new AppError({
      message: options.expiredMessage,
      statusCode: 400,
      code: 'OTP_EXPIRED_OR_NOT_FOUND',
    });
  }
  if (state.otp !== options.otp) {
    recordInvalidOtpAttempt(options.key, state);
  }
  memoryStore.delete(options.key);
  return state;
}

const INTERNAL_DONOR_EMAIL_DOMAIN = '@donor.smartblood.local';

function resolveDonorAccountEmail(input: { email?: string; cccd: string }): string {
  const trimmed = input.email?.trim();
  if (trimmed) return trimmed;
  return `cccd-${input.cccd}${INTERNAL_DONOR_EMAIL_DOMAIN}`;
}

export async function registerDonorAccount(options: {
  input: RegisterDonorInput;
  ip: string | null;
}) {
  const effectiveEmail = resolveDonorAccountEmail(options.input);
  const matKhauHash = await bcrypt.hash(options.input.matKhau, BCRYPT_SALT_ROUNDS);
  const created = await callRegisterDonorAccount({
    ...options.input,
    email: effectiveEmail,
    matKhauHash,
    ip: options.ip,
  });

  // Luu OTP du phong trong memoryStore de duy tri tuong thich neu he thong can xac minh
  const otp = generateSixDigitOtp();
  memoryStore.set<EmailOtpState>(`otp:verify:${effectiveEmail}`, {
    value: { otp, userId: created.userId, attempts: 0 },
    ttlSeconds: TTL_POLICIES.EMAIL_OTP_SECONDS,
  });

  const authUser: AuthUser = {
    userId: created.userId,
    email: effectiveEmail,
    vaiTro: 'REGISTERED_DONOR',
    hospitalId: null,
    laNguoiPheDuyet: false,
  };
  const profile = await getUserProfile(authUser);
  const accessToken = signAccessToken(authUser);

  return {
    userId: created.userId,
    email: created.email,
    trangThai: created.trangThai,
    accessToken,
    user: authUser,
    profile: profile.profile,
  };
}

export async function verifyDonorEmailOtp(options: {
  input: VerifyEmailOtpInput;
  ip: string | null;
}) {
  const state = consumeOtpCode({
    key: `otp:verify:${options.input.email}`,
    otp: options.input.otp,
    expiredMessage: 'Mã OTP xác minh đã hết hạn hoặc không tồn tại.',
  });
  const activated = await callActivateDonorAccount({
    userId: state.userId,
    cccd: options.input.cccd,
    ngaySinh: options.input.ngaySinh,
    ip: options.ip,
  });
  const authUser: AuthUser = {
    userId: activated.userId,
    email: options.input.email,
    vaiTro: 'REGISTERED_DONOR',
    hospitalId: null,
    laNguoiPheDuyet: false,
  };
  const profile = await getUserProfile(authUser);
  return {
    accessToken: signAccessToken(authUser),
    user: authUser,
    profile: profile.profile,
  };
}

async function notifyTempLockWarning(options: {
  email: string;
  lockLevel: number;
  mins: number;
}): Promise<void> {
  if (options.lockLevel < 1) {
    return;
  }
  await sendEmail({
    to: options.email,
    subject: '[SmartBlood] Cảnh báo đăng nhập sai nhiều lần',
    html: `<p>Tài khoản vừa bị tạm khóa ${options.mins} phút do nhập sai mật khẩu.</p>`,
  });
}

async function lockAccountTemporarily(options: {
  userId: string;
  email: string;
  lockLevel: number;
  ip: string | null;
}): Promise<never> {
  const levels = TTL_POLICIES.LOGIN_LOCK_LEVELS_SECONDS;
  const durationSec = levels[Math.min(options.lockLevel, levels.length - 1)]!;
  const mins = Math.round(durationSec / 60);
  memoryStore.set<LoginLockState>(`lock:user:${options.userId}`, {
    value: {
      failures: 0,
      lockLevel: options.lockLevel + 1,
      lockedUntilMs: Date.now() + durationSec * 1000,
    },
    ttlSeconds: Math.max(durationSec, 3600),
  });
  await callRecordAuthAudit({
    userId: options.userId,
    hanhDong: 'LOGIN_TEMP_LOCKED',
    chiTiet: JSON.stringify({ durationSec, lockLevel: options.lockLevel + 1 }),
    ip: options.ip,
  });
  await notifyTempLockWarning({ email: options.email, lockLevel: options.lockLevel, mins });
  throw new AppError({
    message: `Đăng nhập sai quá nhiều lần. Tài khoản tạm khóa ${mins} phút.`,
    statusCode: 429,
    code: 'ACCOUNT_TEMPORARILY_LOCKED',
  });
}

const DEFAULT_LOCK_STATE: LoginLockState = { failures: 0, lockLevel: 0, lockedUntilMs: 0 };

async function handleFailedLogin(options: {
  userId: string;
  email: string;
  ip: string | null;
}): Promise<never> {
  const lockKey = `lock:user:${options.userId}`;
  const current = memoryStore.get<LoginLockState>(lockKey) ?? DEFAULT_LOCK_STATE;
  const nextFailures = current.failures + 1;
  if (nextFailures >= TTL_POLICIES.LOGIN_MAX_FAILURES) {
    return lockAccountTemporarily({ ...options, lockLevel: current.lockLevel });
  }
  memoryStore.set<LoginLockState>(lockKey, {
    value: { ...current, failures: nextFailures },
    ttlSeconds: TTL_POLICIES.LOGIN_LOCK_LEVELS_SECONDS[2],
  });
  await callRecordAuthAudit({
    userId: options.userId,
    hanhDong: 'LOGIN_FAILED',
    chiTiet: JSON.stringify({ failures: nextFailures }),
    ip: options.ip,
  });
  throw new AppError({
    message: 'Thông tin đăng nhập không chính xác.',
    statusCode: 401,
    code: 'INVALID_CREDENTIALS',
  });
}

function assertAccountNotLocked(user: UserAuthRow): void {
  if (user.trangThai === 'LOCKED') {
    throw new AppError({
      message: 'Tài khoản đã bị quản trị viên khóa. Vui lòng liên hệ Hội Chữ Thập Đỏ.',
      statusCode: 403,
      code: 'ACCOUNT_LOCKED_BY_ADMIN',
    });
  }
  const lockState = memoryStore.get<LoginLockState>(`lock:user:${user.id}`);
  if (lockState && lockState.lockedUntilMs > Date.now()) {
    const waitSec = Math.ceil((lockState.lockedUntilMs - Date.now()) / 1000);
    throw new AppError({
      message: `Tài khoản đang tạm khóa. Vui lòng thử lại sau ${waitSec} giây.`,
      statusCode: 429,
      code: 'ACCOUNT_TEMPORARILY_LOCKED',
    });
  }
}

async function buildLoginResponse(user: UserAuthRow) {
  const authUser: AuthUser = {
    userId: user.id,
    email: user.email,
    vaiTro: user.vaiTro,
    hospitalId: user.hospitalId,
    laNguoiPheDuyet: user.laNguoiPheDuyet,
  };
  const profile = await getUserProfile(authUser);
  return {
    accessToken: signAccessToken(authUser),
    user: authUser,
    profile: profile.profile,
  };
}

export async function loginAccount(input: LoginInput, ip: string | null = null) {
  const user = await findUserByEmailOrCccd(input.identifier);
  if (!user) {
    throw new AppError({
      message: 'Thông tin đăng nhập không chính xác.',
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });
  }
  assertAccountNotLocked(user);
  const passwordMatch = await bcrypt.compare(input.matKhau, user.matKhauHash);
  if (!passwordMatch) {
    return handleFailedLogin({ userId: user.id, email: user.email, ip });
  }
  if (user.trangThai === 'PENDING_VERIFY') {
    throw new AppError({
      message: 'Tài khoản chưa xác minh email OTP.',
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED',
    });
  }
  memoryStore.delete(`lock:user:${user.id}`);
  return buildLoginResponse(user);
}

async function issueForgotPasswordOtp(email: string, userId: string): Promise<void> {
  const otp = generateSixDigitOtp();
  memoryStore.set<EmailOtpState>(`otp:reset:${email}`, {
    value: { otp, userId, attempts: 0 },
    ttlSeconds: TTL_POLICIES.EMAIL_OTP_SECONDS,
  });
  logger.info(`[FORGOT_PASSWORD_OTP] Da tao ma OTP quen mat khau cho ${email}: ${otp}`);
  await sendEmail({
    to: email,
    subject: '[SmartBlood] Mã OTP đặt lại mật khẩu',
    html: buildOtpEmailHtml({
      title: 'Yêu cầu đặt lại mật khẩu',
      otp,
      description: 'Sử dụng mã OTP bên dưới để thiết lập mật khẩu mới cho tài khoản SmartBlood.',
    }),
  });
}

export async function requestForgotPasswordOtp(input: ForgotPasswordInput): Promise<void> {
  const cooldownKey = `cooldown:reset:${input.email}`;
  if (memoryStore.get<boolean>(cooldownKey)) {
    throw new AppError({
      message: 'Vui lòng chờ 60 giây trước khi yêu cầu gửi lại mã OTP.',
      statusCode: 429,
      code: 'OTP_RESEND_COOLDOWN',
    });
  }
  const user = await findUserByEmail(input.email);
  memoryStore.set<boolean>(cooldownKey, {
    value: true,
    ttlSeconds: TTL_POLICIES.EMAIL_OTP_COOLDOWN_SECONDS,
  });
  if (user) {
    await issueForgotPasswordOtp(user.email, user.id);
  }
}

export async function resetPasswordWithOtp(options: {
  input: ResetPasswordInput;
  ip: string | null;
}): Promise<void> {
  const state = consumeOtpCode({
    key: `otp:reset:${options.input.email}`,
    otp: options.input.otp,
    expiredMessage: 'Mã OTP đặt lại mật khẩu đã hết hạn hoặc không tồn tại.',
  });
  const newHash = await bcrypt.hash(options.input.matKhauMoi, BCRYPT_SALT_ROUNDS);
  await callUpdateUserPassword({
    userId: state.userId,
    matKhauHash: newHash,
    ip: options.ip,
  });
  memoryStore.delete(`lock:user:${state.userId}`);
}

function computeRecoveryStatus(lastDonationDate: Date | null): {
  recoveryPercent: number;
  daysRemaining: number;
} {
  if (!lastDonationDate) {
    return { recoveryPercent: 100, daysRemaining: 0 };
  }
  const minDays = MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS;
  const elapsedDays = Math.floor(
    (Date.now() - lastDonationDate.getTime()) / (24 * 60 * 60 * 1000),
  );
  return {
    daysRemaining: Math.max(0, minDays - elapsedDays),
    recoveryPercent: Math.min(100, Math.round((elapsedDays / minDays) * 100)),
  };
}

export async function getDonorDonationHistory(options: {
  userId: string;
  query: HistoryListQuery;
}) {
  const result = await queryDonorHistory(options);
  const recovery = computeRecoveryStatus(result.lastDonationDate);
  const pagination = buildPaginationMeta({
    page: options.query.page,
    limit: options.query.limit,
    total: result.total,
  });
  return {
    summary: {
      totalDonations: result.total,
      totalVolumeMl: result.totalVolumeMl,
      ...recovery,
    },
    items: result.rows,
    pagination,
  };
}

let cachedCertificateBgBuffer: Buffer | null | undefined;

function formatCertificateDate(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function getCertificateBackgroundBuffer(): Buffer | null {
  if (cachedCertificateBgBuffer !== undefined) {
    return cachedCertificateBgBuffer;
  }
  const bgPath = resolveBackendAssetPath('certificate-bg.jpg');
  cachedCertificateBgBuffer = bgPath ? fs.readFileSync(bgPath) : null;
  return cachedCertificateBgBuffer;
}

function drawCertificateContent(
  doc: PDFKit.PDFDocument,
  options: { cert: CertificateRow; qrBuffer: Buffer },
): void {
  const { cert, qrBuffer } = options;
  const { regularFont, boldFont } = registerVietnameseFonts(doc);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const contentX = 64;
  const contentWidth = pageWidth - contentX * 2;

  // Hinh nen giay chung nhan 3D bieu tuong Chu Thap Do
  const bgBuffer = getCertificateBackgroundBuffer();
  if (bgBuffer) {
    doc.save();
    doc.opacity(0.72);
    doc.image(bgBuffer, 24, 24, {
      width: pageWidth - 48,
      height: pageHeight - 48,
    });
    doc.restore();
  }

  // Khung vien y te trang trong
  doc.rect(24, 24, pageWidth - 48, pageHeight - 48).lineWidth(3).stroke('#00558F');
  doc.rect(32, 32, pageWidth - 64, pageHeight - 64).lineWidth(1).stroke('#BAE6FD');

  doc
    .font(boldFont)
    .fillColor('#00558F')
    .fontSize(12)
    .text(normalizePdfText('HỘI CHỮ THẬP ĐỎ THÀNH PHỐ ĐỒNG NAI — SMARTBLOOD'), contentX, 54, {
      width: contentWidth,
      align: 'center',
    });

  doc.moveDown(0.5);
  doc
    .font(boldFont)
    .fillColor('#BA1C1D')
    .fontSize(24)
    .text(normalizePdfText('GIẤY CHỨNG NHẬN HIẾN MÁU NHÂN ĐẠO'), contentX, doc.y, {
      width: contentWidth,
      align: 'center',
    });

  doc.moveDown(0.35);
  doc
    .font(regularFont)
    .fillColor('#475569')
    .fontSize(11)
    .text(
      normalizePdfText('Ghi nhận nghĩa cử cao đẹp hiến máu cứu người tình nguyện'),
      contentX,
      doc.y,
      {
        width: contentWidth,
        align: 'center',
      },
    );

  // Noi dung chi tiet (tinh toa do X chinh xac de khong bao gio chong chu)
  doc.moveDown(1.3);
  const nameLineY = doc.y;
  const namePrefix = normalizePdfText('Chứng nhận Ông/Bà: ');
  const donorUpperName = normalizePdfText(cert.hoTen.toLocaleUpperCase('vi-VN'));
  doc.font(regularFont).fillColor('#0F172A').fontSize(14);
  const namePrefixWidth = doc.widthOfString(namePrefix);
  doc.text(namePrefix, contentX, nameLineY, { lineBreak: false });
  doc
    .font(boldFont)
    .fillColor('#00558F')
    .fontSize(14.5)
    .text(donorUpperName, contentX + namePrefixWidth, nameLineY - 0.5, {
      width: Math.max(120, contentWidth - namePrefixWidth),
    });

  doc.moveDown(0.55);
  const cccdLineY = doc.y;
  const cccdPrefix = normalizePdfText(`Số CCCD: ${cert.cccd}     |     Nhóm máu: `);
  const bloodGroupText = normalizePdfText(`${cert.nhomMau}${cert.rhFactor}`);
  doc.font(regularFont).fillColor('#0F172A').fontSize(13);
  const cccdPrefixWidth = doc.widthOfString(cccdPrefix);
  doc.text(cccdPrefix, contentX, cccdLineY, { lineBreak: false });
  doc
    .font(boldFont)
    .fillColor('#BA1C1D')
    .fontSize(13.5)
    .text(bloodGroupText, contentX + cccdPrefixWidth, cccdLineY - 0.5, {
      width: Math.max(80, contentWidth - cccdPrefixWidth),
    });

  doc.moveDown(0.55);
  doc
    .font(regularFont)
    .fillColor('#0F172A')
    .fontSize(13)
    .text(
      normalizePdfText(
        `Đã tham gia hiến máu tình nguyện tại: ${cert.tenSuKien} (${cert.diaDiem})`,
      ),
      contentX,
      doc.y,
      { width: contentWidth, lineGap: 4 },
    );

  doc.moveDown(0.55);
  doc
    .font(regularFont)
    .fillColor('#0F172A')
    .fontSize(13)
    .text(
      normalizePdfText(
        `Thể tích hiến: ${cert.theTich} ml     |     Ngày hiến: ${formatCertificateDate(cert.ngayHien)}`,
      ),
      contentX,
      doc.y,
      { width: contentWidth },
    );

  doc.moveDown(0.55);
  doc
    .font(regularFont)
    .fillColor('#334155')
    .fontSize(11.5)
    .text(normalizePdfText(`Mã túi máu: ${cert.maVachTuiMau}`), contentX, doc.y, {
      width: contentWidth,
    });

  // Dau do dien tu ben trai
  const stampX = 148;
  const stampY = pageHeight - 122;
  doc.circle(stampX, stampY, 48).lineWidth(2).stroke('#BA1C1D');
  doc.circle(stampX, stampY, 43).lineWidth(0.75).stroke('#FCA5A5');
  doc
    .font(boldFont)
    .fillColor('#BA1C1D')
    .fontSize(8.2)
    .text(normalizePdfText('DẤU ĐỎ ĐIỆN TỬ\nSMARTBLOOD\nĐỒNG NAI'), stampX - 44, stampY - 19, {
      width: 88,
      align: 'center',
      lineGap: 2.5,
    });

  // Ma QR ben phai
  const qrSize = 112;
  const qrX = pageWidth - 180;
  const qrY = pageHeight - 178;
  doc.image(qrBuffer, qrX, qrY, { width: qrSize });
  doc
    .font(regularFont)
    .fillColor('#64748B')
    .fontSize(8.5)
    .text(normalizePdfText('Quét QR để xác thực chứng nhận'), qrX - 18, qrY + qrSize + 5, {
      width: qrSize + 36,
      align: 'center',
    });
}

async function renderCertificatePdf(cert: CertificateRow): Promise<Buffer> {
  const verifyUrl = `${resolveClientBaseUrl()}/verify-certificate/${cert.historyId}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 160 });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    drawCertificateContent(doc, { cert, qrBuffer });
    doc.end();
  });
}

export async function generateDonorCertificatePdf(options: {
  historyId: string;
  userId: string;
}): Promise<{ filename: string; buffer: Buffer }> {
  const cert = await findDonorCertificateRecord(options);
  if (!cert) {
    throw new AppError({
      message: 'Không tìm thấy giấy chứng nhận hiến máu phù hợp.',
      statusCode: 404,
      code: 'CERTIFICATE_NOT_FOUND',
    });
  }
  const buffer = await renderCertificatePdf(cert);
  return { filename: `SmartBlood-ChungNhan-${cert.maVachTuiMau}.pdf`, buffer };
}

export async function listUsersForAdmin(query: AdminUserListQuery) {
  const result = await queryAdminUsers(query);
  const now = Date.now();
  const items = result.rows.map((user) => {
    const lock = memoryStore.get<LoginLockState>(`lock:user:${user.id}`);
    const tempLocked = Boolean(lock && lock.lockedUntilMs > now);
    return { ...user, tempLocked };
  });
  const pagination = buildPaginationMeta({
    page: query.page,
    limit: query.limit,
    total: result.total,
  });
  return { items, pagination };
}

export async function getAdminUserStats() {
  return queryAdminUserStats();
}

export async function createAdminUser(options: {
  adminId: string;
  input: AdminCreateUserInput;
  ip: string | null;
}) {
  const existing = await findUserByEmail(options.input.email);
  if (existing) {
    throw new AppError({
      message: 'Email đã được sử dụng trong hệ thống.',
      statusCode: 409,
      code: 'EMAIL_ALREADY_EXISTS',
    });
  }

  const matKhauHash = await bcrypt.hash(options.input.matKhau, BCRYPT_SALT_ROUNDS);
  const isApprover = options.input.vaiTro === 'ADMIN' ? Boolean(options.input.laNguoiPheDuyet) : false;
  const created = await callAdminCreateUser({
    adminId: options.adminId,
    email: options.input.email,
    matKhauHash,
    vaiTro: options.input.vaiTro,
    hospitalId: options.input.vaiTro === 'HOSPITAL_STAFF' ? (options.input.hospitalId ?? null) : null,
    laNguoiPheDuyet: isApprover,
    ip: options.ip,
  });

  return { ...created, tempLocked: false };
}

export async function updateAdminUserRole(options: {
  adminId: string;
  targetUserId: string;
  input: AdminUpdateUserRoleInput;
  ip: string | null;
}) {
  if (options.adminId === options.targetUserId && options.input.vaiTro !== 'ADMIN') {
    throw new AppError({
      message: 'Không thể tự hạ vai trò quản trị của tài khoản đang đăng nhập.',
      statusCode: 400,
      code: 'CANNOT_DEMOTE_SELF',
    });
  }

  const isApprover = options.input.vaiTro === 'ADMIN' ? Boolean(options.input.laNguoiPheDuyet) : false;
  const updated = await callAdminUpdateUserRole({
    adminId: options.adminId,
    targetUserId: options.targetUserId,
    vaiTro: options.input.vaiTro,
    hospitalId: options.input.vaiTro === 'HOSPITAL_STAFF' ? (options.input.hospitalId ?? null) : null,
    laNguoiPheDuyet: isApprover,
    ip: options.ip,
  });

  return { ...updated, tempLocked: false };
}

export async function updateAdminUserStatus(options: {
  adminId: string;
  targetUserId: string;
  input: AdminUpdateUserStatusInput;
  ip: string | null;
}) {
  const updated = await callAdminUpdateUserStatus({
    adminId: options.adminId,
    targetUserId: options.targetUserId,
    trangThai: options.input.trangThai,
    ip: options.ip,
  });
  if (options.input.trangThai === 'ACTIVE') {
    memoryStore.delete(`lock:user:${options.targetUserId}`);
  }
  return { ...updated, tempLocked: false };
}

async function decryptRareDonorContact(row: RawUserProfileRow): Promise<{
  soDienThoai: string | null;
  diaChi: string | null;
}> {
  if (!row.donorId) {
    return { soDienThoai: null, diaChi: null };
  }
  const vault = await findRareVaultByDonorId(row.donorId);
  if (!vault) {
    return { soDienThoai: null, diaChi: null };
  }
  const phone = decryptVaultField(
    { ciphertext: vault.encryptedPhone, iv: vault.ivPhone, authTag: vault.authTagPhone },
    vault.keyVersion,
  );
  const address = decryptVaultField(
    { ciphertext: vault.encryptedAddress, iv: vault.ivAddress, authTag: vault.authTagAddress },
    vault.keyVersion,
  );
  return { soDienThoai: phone, diaChi: address };
}

function mapHospitalProfile(row: RawUserProfileRow): HospitalProfile {
  return {
    hospitalId: row.hospitalId!,
    tenBenhVien: row.tenBenhVien ?? '',
    diaChi: row.benhVienDiaChi ?? row.diaChiBenhVien ?? '',
    soDienThoai: row.benhVienSoDienThoai ?? row.hotlineCapCuu ?? '',
  };
}

async function mapDonorProfile(row: RawUserProfileRow): Promise<DonorProfile> {
  let soDienThoai = row.soDienThoai;
  let diaChi = row.diaChi;
  if (row.laNhomMauHiem && (!soDienThoai || !diaChi)) {
    const rareContact = await decryptRareDonorContact(row);
    soDienThoai = rareContact.soDienThoai ?? soDienThoai;
    diaChi = rareContact.diaChi ?? diaChi;
  }
  return {
    donorId: row.donorId!,
    cccd: row.cccd ?? '',
    hoTen: row.hoTen ?? '',
    ngaySinh: row.ngaySinh instanceof Date ? row.ngaySinh.toISOString().slice(0, 10) : '',
    gioiTinh: row.gioiTinh ?? '',
    soDienThoai,
    diaChi,
    nhomMau: row.nhomMau,
    rhFactor: row.rhFactor,
    laNhomMauHiem: Boolean(row.laNhomMauHiem),
    avatarUrl: row.avatarUrl ?? null,
  };
}

export async function getUserProfile(user: AuthUser): Promise<UserProfileResponse> {
  const row = await queryUserProfile(user.userId);
  if (!row) {
    return { user, profile: null };
  }
  const profileType =
    row.profileType ||
    (user.vaiTro === 'HOSPITAL_STAFF' && (user.hospitalId || row.hospitalId)
      ? 'HOSPITAL'
      : row.donorId
      ? 'DONOR'
      : 'NONE');

  if (profileType === 'NONE') {
    return { user, profile: null };
  }
  if (profileType === 'HOSPITAL') {
    return { user, profile: mapHospitalProfile(row) };
  }
  const donorProfile = await mapDonorProfile(row);
  return { user, profile: donorProfile };
}

export async function updateDonorProfile(options: {
  userId: string;
  input: UpdateDonorProfileInput;
  ip: string | null;
}) {
  const res = await callUpdateDonorProfile({
    userId: options.userId,
    hoTen: options.input.hoTen,
    soDienThoai: options.input.soDienThoai,
    diaChi: options.input.diaChi,
    avatarUrl: options.input.avatarUrl,
    ip: options.ip,
  });
  if (res.laNhomMauHiem && options.input.soDienThoai && options.input.diaChi) {
    await sealRareBloodContactValues({
      donorId: res.donorId,
      nhomMauHiem: 'RARE',
      soDienThoai: options.input.soDienThoai,
      diaChi: options.input.diaChi,
      actorId: options.userId,
      ip: options.ip,
    });
  }
  const user: AuthUser = {
    userId: options.userId,
    email: '',
    vaiTro: 'REGISTERED_DONOR',
    hospitalId: null,
    laNguoiPheDuyet: false,
  };
  return getUserProfile(user);
}

export async function changeAccountPassword(options: {
  userId: string;
  input: ChangePasswordInput;
  ip: string | null;
}) {
  const user = await findUserById(options.userId);
  if (!user) {
    throw new AppError({
      message: 'Không tìm thấy tài khoản người dùng.',
      statusCode: 404,
      code: 'USER_NOT_FOUND',
    });
  }
  const passwordMatch = await bcrypt.compare(options.input.matKhauHienTai, user.matKhauHash);
  if (!passwordMatch) {
    throw new AppError({
      message: 'Mật khẩu hiện tại không chính xác.',
      statusCode: 401,
      code: 'INVALID_CURRENT_PASSWORD',
    });
  }
  if (options.input.matKhauMoi === options.input.matKhauHienTai) {
    throw new AppError({
      message: 'Mật khẩu mới phải khác mật khẩu hiện tại.',
      statusCode: 400,
      code: 'PASSWORD_UNCHANGED',
    });
  }
  const matKhauHash = await bcrypt.hash(options.input.matKhauMoi, BCRYPT_SALT_ROUNDS);
  await callUpdateUserPassword({
    userId: options.userId,
    matKhauHash,
    ip: options.ip,
  });
  return { updated: true };
}

export async function getDonorRegistrations(userId: string) {
  return queryMyRegistrations(userId);
}

export async function registerDonorSchedule(options: {
  userId: string;
  eventId: string;
  luongMauDangKy: number;
  khaiBaoSucKhoe?: string;
}) {
  return insertDonorScheduleRegistration(options);
}
