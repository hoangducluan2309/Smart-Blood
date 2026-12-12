import sql from 'mssql';

import { mainPool } from '../../config/database.js';
import { MEDICAL_THRESHOLDS } from '../../config/medical-thresholds.js';
import type { BloodType, CheckInStep, RhFactor } from '../../types/domain.js';
import type { LookupCccdInput, SubmitCheckInInput } from './schemas.js';

export interface LookupDonorRow {
  matched: boolean;
  isNewDonor: boolean;
  eligible: boolean;
  lastDonationDate: Date | null;
  nextEligibleDate: Date | null;
  daysSinceLastDonation: number | null;
  hoTen: string | null;
  ngaySinh: Date | null;
  gioiTinh: 'NAM' | 'NU' | 'KHAC' | null;
  soDienThoai: string | null;
  diaChi: string | null;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean;
}

export interface SubmitCheckInRow {
  checkInId: string;
  stt: number;
  thoiGianCheckIn: Date;
  trackingToken: string;
  buocHienTai: CheckInStep;
  donorId: string;
  hoTen: string;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean;
  isDuplicateRequest: boolean;
}

export async function callLookupDonorByCccd(
  input: LookupCccdInput,
): Promise<LookupDonorRow> {
  const req = mainPool.request();
  req.input('CCCD', sql.Char(12), input.cccd);
  req.input('NgaySinh', sql.Date, input.ngaySinh ?? null);
  req.input('MinIntervalDays', sql.Int, MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS);

  const result = await req.execute<LookupDonorRow>('dbo.usp_LookupDonorByCCCD');
  return result.recordset[0]!;
}

export interface EventTimingRow {
  id: string;
  trangThai: string;
  ngayToChuc: Date;
  gioKetThuc: string | null;
}

export async function findEventTimingById(eventId: string): Promise<EventTimingRow | null> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, eventId);
  const result = await req.query<EventTimingRow>(`
    SELECT TOP 1
      id,
      trangThai,
      ngayToChuc,
      CONVERT(VARCHAR(8), gioKetThuc, 108) AS gioKetThuc
    FROM dbo.DonationEvents
    WHERE id = @EventId;
  `);
  return result.recordset[0] ?? null;
}

export async function callSubmitDonorCheckIn(options: {
  input: SubmitCheckInInput;
  trackingToken: string;
}): Promise<SubmitCheckInRow> {
  const { input, trackingToken } = options;
  const req = mainPool.request();
  req.input('ClientRequestId', sql.UniqueIdentifier, input.clientRequestId);
  req.input('EventId', sql.UniqueIdentifier, input.eventId);
  req.input('CCCD', sql.Char(12), input.cccd);
  req.input('HoTen', sql.NVarChar(150), input.hoTen);
  req.input('NgaySinh', sql.Date, input.ngaySinh);
  req.input('GioiTinh', sql.NVarChar(10), input.gioiTinh);
  req.input('SoDienThoai', sql.VarChar(15), input.soDienThoai);
  req.input('DiaChi', sql.NVarChar(300), input.diaChi);
  req.input('LuongMauDangKy', sql.Int, input.luongMauDangKy);
  req.input('DaDongYXuLyDuLieu', sql.Bit, input.daDongYXuLyDuLieu ? 1 : 0);
  req.input('KhaiBaoSucKhoe', sql.NVarChar(1000), input.khaiBaoSucKhoe);
  req.input('TrackingToken', sql.VarChar(128), trackingToken);
  req.input('MinIntervalDays', sql.Int, MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS);

  const result = await req.execute<SubmitCheckInRow>('dbo.usp_SubmitDonorCheckIn');
  return result.recordset[0]!;
}
