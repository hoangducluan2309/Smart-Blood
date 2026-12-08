import { AppError } from '../../shared/app-error.js';
import type { AuthUser } from '../../types/domain.js';

const PARTNER_HOSPITALS: Record<string, string> = {
  '11111111-1111-1111-1111-111111111101': '11111111-1111-1111-1111-111111111102',
  '11111111-1111-1111-1111-111111111102': '11111111-1111-1111-1111-111111111101',
};

export function isPartnerHospitalId(hospitalId?: string | null): boolean {
  return Boolean(hospitalId && Object.hasOwn(PARTNER_HOSPITALS, hospitalId.toLowerCase()));
}

export function isEmergencyFromPartnerHospital(
  actorHospitalId: string | null,
  requestHospitalId: string,
): boolean {
  if (!actorHospitalId) return false;
  const partnerId = PARTNER_HOSPITALS[actorHospitalId.toLowerCase()];
  return partnerId === requestHospitalId.toLowerCase();
}

export function resolveEmergencyHospitalId(
  user: Pick<AuthUser, 'vaiTro' | 'hospitalId'>,
  requestedHospitalId?: string,
): string {
  if (user.vaiTro === 'ADMIN') {
    if (!requestedHospitalId) {
      throw new AppError({
        message: 'Admin phải chọn bệnh viện cần hỗ trợ.',
        statusCode: 400,
        code: 'SOS_HOSPITAL_REQUIRED',
      });
    }
    if (!Object.hasOwn(PARTNER_HOSPITALS, requestedHospitalId.toLowerCase())) {
      throw new AppError({
        message: 'SOS hiện chỉ hỗ trợ Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.',
        statusCode: 400,
        code: 'SOS_HOSPITAL_NOT_SUPPORTED',
      });
    }
    return requestedHospitalId;
  }

  if (user.vaiTro !== 'HOSPITAL_STAFF') {
    throw new AppError({
      message: 'Tài khoản không được phép phát lệnh SOS.',
      statusCode: 403,
      code: 'FORBIDDEN_EMERGENCY_ALERT',
    });
  }
  if (!user.hospitalId) {
    throw new AppError({
      message: 'Tài khoản bệnh viện chưa được liên kết với bệnh viện.',
      statusCode: 403,
      code: 'HOSPITAL_ACCOUNT_NOT_LINKED',
    });
  }
  if (requestedHospitalId && requestedHospitalId.toLowerCase() !== user.hospitalId.toLowerCase()) {
    throw new AppError({
      message: 'Tài khoản bệnh viện không được phát lệnh thay bệnh viện khác.',
      statusCode: 403,
      code: 'HOSPITAL_SCOPE_MISMATCH',
    });
  }
  return user.hospitalId;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveLeaderEscalationEmails(
  oncallEmails: readonly string[],
  approverEmails: readonly string[],
): string[] {
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const raw of [...oncallEmails, ...approverEmails]) {
    const email = raw.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    resolved.push(email);
  }
  return resolved;
}

export function buildLeaderEscalationEmailContent(options: {
  emergencyId: string;
  tenBenhVien: string;
  maBenhAn: string;
  bloodLabel: string;
  unitsNeeded: number;
  mucDoKhan: string;
  createdAt: Date | string;
  timeoutMinutes: number;
  appBaseUrl: string;
}): { subject: string; html: string } {
  const urgencyLabel = options.mucDoKhan === 'NGUY_CAP' ? 'NGUY CẤP' : 'RẤT KHẨN';
  const createdDate = options.createdAt instanceof Date ? options.createdAt : new Date(options.createdAt);
  const formattedTime = Number.isNaN(createdDate.getTime())
    ? String(options.createdAt)
    : new Intl.DateTimeFormat('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour12: false,
      }).format(createdDate);

  const safeHospital = escapeHtml(options.tenBenhVien);
  const safeCaseId = escapeHtml(options.maBenhAn);
  const safeBlood = escapeHtml(options.bloodLabel);
  const safeEmergencyId = escapeHtml(options.emergencyId);
  const hospitalPageUrl = `${options.appBaseUrl.replace(/\/+$/, '')}/app/hospital`;

  const subject =
    `[KHẨN CẤP - BÁO LÃNH ĐẠO] Lệnh SOS quá ${options.timeoutMinutes} phút chưa phản hồi — ` +
    `${options.tenBenhVien} cần ${options.unitsNeeded} túi ${options.bloodLabel}`;

  const html = [
    '<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;border:2px solid #DC2626;border-radius:12px;background:#FFFFFF;">',
    '<div style="background:#B91C1C;color:#FFFFFF;padding:14px 18px;border-radius:8px;margin-bottom:18px;">',
    '<h2 style="margin:0;font-size:18px;">🚨 CẢNH BÁO LÃNH ĐẠO: LỆNH SOS CHƯA CÓ PHẢN HỒI</h2>',
    `<p style="margin:6px 0 0;font-size:13px;opacity:0.95;">Đã quá ${options.timeoutMinutes} phút kể từ lúc phát lệnh nhưng nhân viên Hội Chữ thập đỏ chưa xác nhận/phản hồi tình trạng máu.</p>`,
    '</div>',
    '<table style="width:100%;border-collapse:collapse;font-size:14px;color:#0F172A;margin-bottom:18px;">',
    `<tr><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#475569;width:40%;">Bệnh viện yêu cầu</td><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-weight:bold;">${safeHospital}</td></tr>`,
    `<tr><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#475569;">Mức độ khẩn</td><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-weight:bold;color:#DC2626;">${urgencyLabel}</td></tr>`,
    `<tr><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#475569;">Nhóm máu &amp; số lượng</td><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-weight:bold;color:#B91C1C;">${options.unitsNeeded} túi nhóm ${safeBlood}</td></tr>`,
    `<tr><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#475569;">Mã hồ sơ bệnh nhân</td><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;font-family:monospace;font-weight:bold;">${safeCaseId}</td></tr>`,
    `<tr><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;color:#475569;">Thời điểm phát lệnh (VN)</td><td style="padding:8px 10px;border-bottom:1px solid #E2E8F0;">${escapeHtml(formattedTime)}</td></tr>`,
    `<tr><td style="padding:8px 10px;color:#475569;">Mã lệnh SOS</td><td style="padding:8px 10px;font-family:monospace;font-size:12px;">${safeEmergencyId}</td></tr>`,
    '</table>',
    '<div style="text-align:center;margin:20px 0;">',
    `<a href="${escapeHtml(hospitalPageUrl)}" style="display:inline-block;background:#DC2626;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:8px;font-size:14px;">Mở trang Điều phối &amp; Phản hồi SOS ngay</a>`,
    '</div>',
    '<p style="color:#64748B;font-size:12px;margin-bottom:0;">Email tự động từ hệ thống SmartBlood — Hội Chữ Thập Đỏ TP. Biên Hòa.</p>',
    '</div>',
  ].join('');

  return { subject, html };
}
