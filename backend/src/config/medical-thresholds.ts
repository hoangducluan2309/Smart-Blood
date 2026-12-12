import type { BloodType, RhFactor } from '../types/domain.js';

/**
 * Ngưỡng tuyển chọn người hiến máu toàn phần theo Thông tư 26/2013/TT-BYT:
 * - Điều 4, khoản 1: cân nặng (nữ >= 42 kg, nam >= 45 kg), huyết áp (100 - <160 / 60 - <100 mmHg),
 *   nhịp tim (60 - 90 lần/phút), hemoglobin (>= 120 g/L; > 350 ml cần >= 125 g/L).
 * - Điều 5, khoản 1: thể tích hiến (42 - <45 kg tối đa 250 ml; >= 45 kg tối đa 9 ml/kg và <= 500 ml).
 * - Điều 6, khoản 1: khoảng cách tối thiểu giữa 2 lần hiến toàn phần >= 12 tuần (84 ngày).
 */
export const MEDICAL_THRESHOLDS = {
  MIN_DONATION_INTERVAL_DAYS: 84,
  MIN_WEIGHT_FEMALE_KG: 42,
  MIN_WEIGHT_MALE_KG: 45,
  /** Giữ bí danh tương thích cho ngưỡng nam/mặc định (>= 45 kg). */
  MIN_WEIGHT_KG: 45,
  MAX_VOLUME_UNDER_45KG_ML: 250,
  MAX_VOLUME_PER_KG_ML: 9,
  MAX_SINGLE_DONATION_VOLUME_ML: 500,
  SYSTOLIC_MIN_MMHG: 100,
  SYSTOLIC_MAX_EXCLUSIVE_MMHG: 160,
  DIASTOLIC_MIN_MMHG: 60,
  DIASTOLIC_MAX_EXCLUSIVE_MMHG: 100,
  HEART_RATE_MIN_BPM: 60,
  HEART_RATE_MAX_BPM: 90,
  MIN_HEMOGLOBIN_G_DL: 12.0,
  MIN_HEMOGLOBIN_OVER_350ML_G_DL: 12.5,
  RED_CELL_SHELF_LIFE_DAYS: 35,
} as const;

export function hasDonationRecoveryPeriodElapsed(daysSinceLastDonation: number | null): boolean {
  return (
    daysSinceLastDonation === null ||
    daysSinceLastDonation >= MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS
  );
}

export type DonorGender = 'NAM' | 'NU' | 'KHAC';

export interface ClinicalVitalsInput {
  huyetApTamThu: number;
  huyetApTamTruong: number;
  nhipTim: number;
  canNang: number;
  gioiTinh?: DonorGender | string | null;
  theTichDuocPhep?: number | null;
}

export function getMinWeightByGender(gioiTinh?: DonorGender | string | null): number {
  return gioiTinh === 'NU'
    ? MEDICAL_THRESHOLDS.MIN_WEIGHT_FEMALE_KG
    : MEDICAL_THRESHOLDS.MIN_WEIGHT_MALE_KG;
}

export function getMinHemoglobinByVolume(theTichMl?: number | null): number {
  return theTichMl !== null && theTichMl !== undefined && theTichMl > 350
    ? MEDICAL_THRESHOLDS.MIN_HEMOGLOBIN_OVER_350ML_G_DL
    : MEDICAL_THRESHOLDS.MIN_HEMOGLOBIN_G_DL;
}

export function evaluateClinicalVitals(vitals: ClinicalVitalsInput): string[] {
  const reasons: string[] = [];
  const minWeight = getMinWeightByGender(vitals.gioiTinh);

  if (vitals.canNang < minWeight) {
    reasons.push(`Cân nặng dưới ngưỡng ${minWeight} kg (Điều 4 TT 26/2013/TT-BYT)`);
  } else if (vitals.theTichDuocPhep !== null && vitals.theTichDuocPhep !== undefined) {
    if (
      vitals.canNang < MEDICAL_THRESHOLDS.MIN_WEIGHT_MALE_KG &&
      vitals.theTichDuocPhep > MEDICAL_THRESHOLDS.MAX_VOLUME_UNDER_45KG_ML
    ) {
      reasons.push(
        `Người có cân nặng từ 42 đến dưới 45 kg chỉ được hiến tối đa ${MEDICAL_THRESHOLDS.MAX_VOLUME_UNDER_45KG_ML} ml (Điều 5 TT 26/2013/TT-BYT)`,
      );
    } else if (
      vitals.theTichDuocPhep > MEDICAL_THRESHOLDS.MAX_SINGLE_DONATION_VOLUME_ML ||
      vitals.theTichDuocPhep > vitals.canNang * MEDICAL_THRESHOLDS.MAX_VOLUME_PER_KG_ML
    ) {
      reasons.push(
        `Thể tích hiến ${vitals.theTichDuocPhep} ml vượt quá mức tối đa 9 ml/kg cân nặng hoặc 500 ml (Điều 5 TT 26/2013/TT-BYT)`,
      );
    }
  }

  if (
    vitals.huyetApTamThu < MEDICAL_THRESHOLDS.SYSTOLIC_MIN_MMHG ||
    vitals.huyetApTamThu >= MEDICAL_THRESHOLDS.SYSTOLIC_MAX_EXCLUSIVE_MMHG
  ) {
    reasons.push('Huyết áp tâm thu ngoài ngưỡng 100 đến dưới 160 mmHg (Điều 4 TT 26/2013/TT-BYT)');
  }
  if (
    vitals.huyetApTamTruong < MEDICAL_THRESHOLDS.DIASTOLIC_MIN_MMHG ||
    vitals.huyetApTamTruong >= MEDICAL_THRESHOLDS.DIASTOLIC_MAX_EXCLUSIVE_MMHG
  ) {
    reasons.push('Huyết áp tâm trương ngoài ngưỡng 60 đến dưới 100 mmHg (Điều 4 TT 26/2013/TT-BYT)');
  }
  if (
    vitals.nhipTim < MEDICAL_THRESHOLDS.HEART_RATE_MIN_BPM ||
    vitals.nhipTim > MEDICAL_THRESHOLDS.HEART_RATE_MAX_BPM
  ) {
    reasons.push('Nhịp tim ngoài ngưỡng 60 – 90 lần/phút (Điều 4 TT 26/2013/TT-BYT)');
  }

  return reasons;
}

export interface BloodGroup {
  nhomMau: BloodType;
  rhFactor: RhFactor;
}

const RBC_COMPATIBILITY: Record<string, readonly BloodGroup[]> = {
  'O-': [{ nhomMau: 'O', rhFactor: '-' }],
  'O+': [
    { nhomMau: 'O', rhFactor: '+' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'A-': [
    { nhomMau: 'A', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'A+': [
    { nhomMau: 'A', rhFactor: '+' },
    { nhomMau: 'A', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '+' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'B-': [
    { nhomMau: 'B', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'B+': [
    { nhomMau: 'B', rhFactor: '+' },
    { nhomMau: 'B', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '+' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'AB-': [
    { nhomMau: 'AB', rhFactor: '-' },
    { nhomMau: 'A', rhFactor: '-' },
    { nhomMau: 'B', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
  'AB+': [
    { nhomMau: 'AB', rhFactor: '+' },
    { nhomMau: 'AB', rhFactor: '-' },
    { nhomMau: 'A', rhFactor: '+' },
    { nhomMau: 'A', rhFactor: '-' },
    { nhomMau: 'B', rhFactor: '+' },
    { nhomMau: 'B', rhFactor: '-' },
    { nhomMau: 'O', rhFactor: '+' },
    { nhomMau: 'O', rhFactor: '-' },
  ],
};

export function getCompatibleDonorBloodGroups(recipient: BloodGroup): readonly BloodGroup[] {
  const key = `${recipient.nhomMau}${recipient.rhFactor}`;
  return RBC_COMPATIBILITY[key] ?? [];
}
