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
