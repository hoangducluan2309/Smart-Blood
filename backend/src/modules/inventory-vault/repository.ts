import sql from 'mssql';

import { mainPool, priorityPool } from '../../config/database.js';
import { buildOffsetClause } from '../../shared/pagination.js';
import type { BloodBagStatus, BloodType, RhFactor } from '../../types/domain.js';
import type {
  FefoListQuery,
  QuarantineListQuery,
  RecordLabResultInput,
} from './schemas.js';

export interface InventorySummaryRow {
  nhomMau: BloodType;
  rhFactor: RhFactor;
  soLuongTui: number;
  tongTheTichMl: number;
  hanDungGanNhat: Date;
}

export interface BloodBagRow {
  id: string;
  checkInId: string;
  maVachTuiMau: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  theTich: number;
  ngayLayMau: Date;
  ngayHetHan: Date;
  trangThai: BloodBagStatus;
  ketQuaSangLoc: string | null;
  viTriKhoLanh: string | null;
  daysRemaining: number;
}

export interface RareDonorEncryptedRow {
  donorId: string;
  hoTen: string;
  nhomMauHiem: string;
  keyVersion: number;
  encryptedPhone: Buffer;
  ivPhone: Buffer;
  authTagPhone: Buffer;
  encryptedAddress: Buffer;
  ivAddress: Buffer;
  authTagAddress: Buffer;
  expiresAt?: Date;
}

const FEFO_WHERE = `
  WHERE trangThai = 'IN_STOCK' AND ngayHetHan > SYSUTCDATETIME()
    AND (@NhomMau IS NULL OR nhomMau = @NhomMau)
    AND (@RhFactor IS NULL OR rhFactor = @RhFactor)
    AND (@Search IS NULL OR maVachTuiMau LIKE @Search)
    AND (@ExpiryLevel IS NULL
      OR (@ExpiryLevel = 'RED' AND DATEDIFF(DAY, SYSUTCDATETIME(), ngayHetHan) < 7)
      OR (@ExpiryLevel = 'YELLOW'
        AND DATEDIFF(DAY, SYSUTCDATETIME(), ngayHetHan) BETWEEN 7 AND 15)
      OR (@ExpiryLevel = 'GREEN' AND DATEDIFF(DAY, SYSUTCDATETIME(), ngayHetHan) > 15))
`;

const QUARANTINE_WHERE = `
  WHERE trangThai = 'QUARANTINE'
    AND (@NhomMau IS NULL OR nhomMau = @NhomMau)
    AND (@RhFactor IS NULL OR rhFactor = @RhFactor)
    AND (@Search IS NULL OR maVachTuiMau LIKE @Search)
`;

function bindFefoInputs(req: sql.Request, query: FefoListQuery): void {
  req.input('NhomMau', sql.VarChar(2), query.nhomMau ?? null);
  req.input('RhFactor', sql.Char(1), query.rhFactor ?? null);
  req.input('ExpiryLevel', sql.VarChar(10), query.expiryLevel ?? null);
  req.input('Search', sql.VarChar(60), query.search ? `%${query.search}%` : null);
}

function bindQuarantineInputs(req: sql.Request, query: QuarantineListQuery): void {
  req.input('NhomMau', sql.VarChar(2), query.nhomMau ?? null);
  req.input('RhFactor', sql.Char(1), query.rhFactor ?? null);
  req.input('Search', sql.VarChar(60), query.search ? `%${query.search}%` : null);
}

export async function queryInventorySummary(): Promise<InventorySummaryRow[]> {
  const result = await priorityPool.request().query<InventorySummaryRow>(`
    SELECT nhomMau, rhFactor, soLuongTui, tongTheTichMl, hanDungGanNhat
    FROM dbo.vw_BloodInventorySummary
    ORDER BY nhomMau, rhFactor;
  `);
  return result.recordset;
}

export async function queryFefoBags(query: FefoListQuery): Promise<{
  rows: BloodBagRow[];
  total: number;
}> {
  const countReq = mainPool.request();
  bindFefoInputs(countReq, query);
  const countRes = await countReq.query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM dbo.BloodBags ${FEFO_WHERE};`,
  );
  const limitClause = buildOffsetClause(query.page, query.limit);
  const dir = query.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const dataReq = mainPool.request();
  bindFefoInputs(dataReq, query);
  const rowsRes = await dataReq.query<BloodBagRow>(`
    SELECT id, checkInId, maVachTuiMau, nhomMau, rhFactor, theTich,
      ngayLayMau, ngayHetHan, trangThai, ketQuaSangLoc, viTriKhoLanh,
      DATEDIFF(DAY, SYSUTCDATETIME(), ngayHetHan) AS daysRemaining
    FROM dbo.BloodBags ${FEFO_WHERE}
    ORDER BY ngayHetHan ${dir} ${limitClause};
  `);
  return { rows: rowsRes.recordset, total: countRes.recordset[0]?.total ?? 0 };
}

export async function queryQuarantineBags(query: QuarantineListQuery): Promise<{
  rows: BloodBagRow[];
  total: number;
}> {
  const countReq = mainPool.request();
  bindQuarantineInputs(countReq, query);
  const countRes = await countReq.query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM dbo.BloodBags ${QUARANTINE_WHERE};`,
  );
  const limitClause = buildOffsetClause(query.page, query.limit);
  const dataReq = mainPool.request();
  bindQuarantineInputs(dataReq, query);
  const rowsRes = await dataReq.query<BloodBagRow>(`
    SELECT id, checkInId, maVachTuiMau, nhomMau, rhFactor, theTich,
      ngayLayMau, ngayHetHan, trangThai, ketQuaSangLoc, viTriKhoLanh,
      DATEDIFF(DAY, SYSUTCDATETIME(), ngayHetHan) AS daysRemaining
    FROM dbo.BloodBags ${QUARANTINE_WHERE}
    ORDER BY ngayLayMau ASC ${limitClause};
  `);
  return { rows: rowsRes.recordset, total: countRes.recordset[0]?.total ?? 0 };
}

export async function callRecordBloodBagLabResult(options: {
  bloodBagId: string;
  input: RecordLabResultInput;
  reviewedBy: string;
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('BloodBagId', sql.UniqueIdentifier, options.bloodBagId);
  req.input('KetQuaSangLoc', sql.VarChar(20), options.input.ketQuaSangLoc);
  req.input('NhomMauChinhThuc', sql.VarChar(2), options.input.nhomMauChinhThuc);
  req.input('RhFactorChinhThuc', sql.Char(1), options.input.rhFactorChinhThuc);
  req.input('ViTriKhoLanh', sql.NVarChar(100), options.input.viTriKhoLanh ?? null);
  req.input('ReviewedBy', sql.UniqueIdentifier, options.reviewedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const result = await req.execute<{
    id: string;
    donorId: string;
    maVachTuiMau: string;
    nhomMau: BloodType;
    rhFactor: RhFactor;
    trangThai: BloodBagStatus;
    ketQuaSangLoc: string;
    ngayHetHan: Date;
  }>('dbo.usp_RecordBloodBagLabResult');
  return result.recordset[0]!;
}

export async function findDonorPlaintextContact(donorId: string): Promise<{
  id: string;
  soDienThoai: string | null;
  diaChi: string | null;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean;
} | null> {
  const req = mainPool.request();
  req.input('DonorId', sql.UniqueIdentifier, donorId);
  const res = await req.query<{
    id: string;
    soDienThoai: string | null;
    diaChi: string | null;
    nhomMau: BloodType | null;
    rhFactor: RhFactor | null;
    laNhomMauHiem: boolean;
  }>(`
    SELECT id, soDienThoai, diaChi, nhomMau, rhFactor, laNhomMauHiem
    FROM dbo.Donors WHERE id = @DonorId;
  `);
  return res.recordset[0] ?? null;
}

export async function callUpsertRareBloodVault(options: {
  donorId: string;
  nhomMauHiem: string;
  keyVersion: number;
  encryptedPhone: Buffer;
  ivPhone: Buffer;
  authTagPhone: Buffer;
  encryptedAddress: Buffer;
  ivAddress: Buffer;
  authTagAddress: Buffer;
  actorId: string | null;
  ip: string | null;
}): Promise<void> {
  const req = mainPool.request();
  req.input('DonorId', sql.UniqueIdentifier, options.donorId);
  req.input('NhomMauHiem', sql.VarChar(20), options.nhomMauHiem);
  req.input('KeyVersion', sql.Int, options.keyVersion);
  req.input('EncryptedPhone', sql.VarBinary(512), options.encryptedPhone);
  req.input('IvPhone', sql.VarBinary(16), options.ivPhone);
  req.input('AuthTagPhone', sql.VarBinary(32), options.authTagPhone);
  req.input('EncryptedAddress', sql.VarBinary(1024), options.encryptedAddress);
  req.input('IvAddress', sql.VarBinary(16), options.ivAddress);
  req.input('AuthTagAddress', sql.VarBinary(32), options.authTagAddress);
  req.input('ActorId', sql.UniqueIdentifier, options.actorId);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  await req.execute('dbo.usp_UpsertRareBloodVault');
}

export async function queryRareVaultDonors(): Promise<RareDonorEncryptedRow[]> {
  const res = await mainPool.request().query<RareDonorEncryptedRow>(`
    SELECT v.donorId, d.hoTen, v.nhomMauHiem, v.keyVersion,
      v.encryptedPhone, v.ivPhone, v.authTagPhone,
      v.encryptedAddress, v.ivAddress, v.authTagAddress
    FROM dbo.RareBloodVault v
    INNER JOIN dbo.Donors d ON d.id = v.donorId
    ORDER BY d.hoTen ASC;
  `);
  return res.recordset;
}

export async function callRequestVaultUnlock(options: {
  requesterId: string;
  donorId: string;
  maBenhAn: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('RequesterId', sql.UniqueIdentifier, options.requesterId);
  req.input('DonorId', sql.UniqueIdentifier, options.donorId);
  req.input('MaBenhAn', sql.NVarChar(50), options.maBenhAn);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    requestId: string;
    requesterId: string;
    donorId: string;
    maBenhAn: string;
    trangThai: string;
    createdAt: Date;
  }>('dbo.usp_RequestRareBloodVaultUnlock');
  return res.recordset[0]!;
}

export async function callEmergencyVaultUnlock(options: {
  requesterId: string;
  donorId: string;
  maBenhAn: string;
  responsibilityConfirmed: boolean;
  openerName: string;
  openerIdNumber: string;
  reason: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('RequesterId', sql.UniqueIdentifier, options.requesterId);
  req.input('DonorId', sql.UniqueIdentifier, options.donorId);
  req.input('MaBenhAn', sql.NVarChar(50), options.maBenhAn);
  req.input('ResponsibilityConfirmed', sql.Bit, options.responsibilityConfirmed);
  req.input('NguoiMoHoTen', sql.NVarChar(150), options.openerName);
  req.input('NguoiMoId', sql.VarChar(50), options.openerIdNumber);
  req.input('LyDoMo', sql.NVarChar(500), options.reason);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    requestId: string;
    requesterId: string;
    donorId: string;
    maBenhAn: string;
    trangThai: string;
    approvedAt: Date;
    expiresAt: Date;
    nguoiMoHoTen: string | null;
    nguoiMoId: string | null;
    lyDoMo: string | null;
  }>('dbo.usp_EmergencyUnlockRareBloodVault');
  return res.recordset[0]!;
}

export async function callUnlockRareBloodVaultWithOtp(options: {
  requestId: string;
  requesterId: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('RequestId', sql.UniqueIdentifier, options.requestId);
  req.input('RequesterId', sql.UniqueIdentifier, options.requesterId);
  req.input('GrantMinutes', sql.Int, 15);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    requestId: string;
    requesterId: string;
    approverId: string | null;
    donorId: string;
    maBenhAn: string;
    trangThai: string;
    approvedAt: Date;
    expiresAt: Date;
  }>('dbo.usp_UnlockRareBloodVaultWithOtp');
  return res.recordset[0]!;
}

export async function callGetRareBloodVaultForReveal(options: {
  requestId: string;
  viewerId: string;
  ip: string | null;
}): Promise<RareDonorEncryptedRow & { expiresAt: Date }> {
  const req = priorityPool.request();
  req.input('RequestId', sql.UniqueIdentifier, options.requestId);
  req.input('ViewerId', sql.UniqueIdentifier, options.viewerId);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<RareDonorEncryptedRow & { expiresAt: Date }>(
    'dbo.usp_GetRareBloodVaultForReveal',
  );
  return res.recordset[0]!;
}

export interface AuditLogRow {
  id: string;
  userId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  actorHospitalName: string | null;
  hanhDong: string;
  chiTiet: string;
  diaChiIP: string | null;
  ipAddress: string | null;
  thoiGianTao: Date;
  thoiGian: Date;
  bangTacDong: string;
  hashTruoc: string;
  hash: string;
}

export interface VaultDonorLookupRow {
  donorId: string;
  hoTen: string;
  nhomMau: string;
  rhFactor: string | null;
  nhomMauHiem: string | null;
}

export interface VaultRequestLookupRow {
  requestId: string;
  maBenhAn: string;
  trangThai: string;
  donorId: string;
  requesterEmail: string | null;
  approverEmail: string | null;
  expiresAt: Date | null;
  nguoiMoHoTen: string | null;
  nguoiMoId: string | null;
  lyDoMo: string | null;
}

export interface VaultUnlockHistoryRow {
  requestId: string;
  donorId: string;
  donorName: string;
  nhomMauHiem: string | null;
  maBenhAn: string;
  trangThai: string;
  requesterEmail: string | null;
  hospitalName: string | null;
  approverEmail: string | null;
  nguoiMoHoTen: string | null;
  nguoiMoId: string | null;
  lyDoMo: string | null;
  createdAt: Date;
  approvedAt: Date | null;
  expiresAt: Date | null;
}

export async function queryAuditLogs(limit = 100): Promise<AuditLogRow[]> {
  const req = mainPool.request();
  req.input('Limit', sql.Int, limit);
  const res = await req.query<AuditLogRow>(`
    SELECT TOP (@Limit)
      a.id,
      a.userId,
      u.email AS actorEmail,
      u.vaiTro AS actorRole,
      h.tenBenhVien AS actorHospitalName,
      a.hanhDong,
      a.chiTiet,
      a.diaChiIP,
      a.diaChiIP AS ipAddress,
      a.thoiGianTao,
      a.thoiGianTao AS thoiGian,
      CASE
        WHEN a.hanhDong LIKE 'VAULT_%' THEN N'RareBloodVault / VaultUnlockRequests'
        WHEN a.hanhDong LIKE 'DISPATCH_%' OR a.hanhDong LIKE '%_DISPATCH' OR a.hanhDong = 'HOSPITAL_RECEIVE_BAG' THEN N'HospitalDispatches / BloodBags'
        WHEN a.hanhDong LIKE 'BLOOD_BAG_%' OR a.hanhDong = 'COLLECT_BLOOD_BAG' THEN N'BloodBags / ScreeningTests'
        WHEN a.hanhDong LIKE '%_EVENT' THEN N'DonationEvents'
        WHEN a.hanhDong IN ('CLINICAL_EXAM', 'RAPID_SCREENING_TEST', 'QUICK_UPDATE_VOLUME') THEN N'DonorCheckIns / ClinicalExams'
        WHEN a.hanhDong LIKE 'LOGIN_%' OR a.hanhDong LIKE 'USER_%' OR a.hanhDong LIKE 'DONOR_%' THEN N'Users / Donors'
        ELSE N'AuditLogs'
      END AS bangTacDong,
      a.hashTruoc,
      a.[hash]
    FROM dbo.AuditLogs a
    LEFT JOIN dbo.Users u ON u.id = a.userId
    LEFT JOIN dbo.Hospitals h ON h.id = u.hospitalId
    ORDER BY a.thoiGianTao DESC, a.id DESC;
  `);
  return res.recordset;
}

export async function queryVaultDonorsByIds(
  donorIds: string[],
): Promise<VaultDonorLookupRow[]> {
  if (donorIds.length === 0) return [];
  const req = mainPool.request();
  const placeholders = donorIds.map((id, idx) => {
    const param = `DonorId${idx}`;
    req.input(param, sql.UniqueIdentifier, id);
    return `@${param}`;
  });
  const res = await req.query<VaultDonorLookupRow>(`
    SELECT
      d.id AS donorId,
      d.hoTen,
      d.nhomMau,
      d.rhFactor,
      v.nhomMauHiem
    FROM dbo.Donors d
    LEFT JOIN dbo.RareBloodVault v ON v.donorId = d.id
    WHERE d.id IN (${placeholders.join(', ')});
  `);
  return res.recordset;
}

export async function queryVaultRequestsByIds(
  requestIds: string[],
): Promise<VaultRequestLookupRow[]> {
  if (requestIds.length === 0) return [];
  const req = mainPool.request();
  const placeholders = requestIds.map((id, idx) => {
    const param = `ReqId${idx}`;
    req.input(param, sql.UniqueIdentifier, id);
    return `@${param}`;
  });
  const res = await req.query<VaultRequestLookupRow>(`
    SELECT
      r.id AS requestId,
      r.maBenhAn,
      r.trangThai,
      r.donorId,
      reqUser.email AS requesterEmail,
      appUser.email AS approverEmail,
      r.expiresAt,
      r.nguoiMoHoTen,
      r.nguoiMoId,
      r.lyDoMo
    FROM dbo.VaultUnlockRequests r
    LEFT JOIN dbo.Users reqUser ON reqUser.id = r.requesterId
    LEFT JOIN dbo.Users appUser ON appUser.id = r.approverId
    WHERE r.id IN (${placeholders.join(', ')});
  `);
  return res.recordset;
}

export async function queryVaultUnlockHistory(limit = 50): Promise<VaultUnlockHistoryRow[]> {
  const req = mainPool.request();
  req.input('Limit', sql.Int, limit);
  const res = await req.query<VaultUnlockHistoryRow>(`
    SELECT TOP (@Limit)
      r.id AS requestId,
      r.donorId,
      d.hoTen AS donorName,
      v.nhomMauHiem,
      r.maBenhAn,
      r.trangThai,
      reqUser.email AS requesterEmail,
      h.tenBenhVien AS hospitalName,
      appUser.email AS approverEmail,
      r.nguoiMoHoTen,
      r.nguoiMoId,
      r.lyDoMo,
      r.createdAt,
      r.approvedAt,
      r.expiresAt
    FROM dbo.VaultUnlockRequests r
    INNER JOIN dbo.Donors d ON d.id = r.donorId
    LEFT JOIN dbo.RareBloodVault v ON v.donorId = r.donorId
    LEFT JOIN dbo.Users reqUser ON reqUser.id = r.requesterId
    LEFT JOIN dbo.Hospitals h ON h.id = reqUser.hospitalId
    LEFT JOIN dbo.Users appUser ON appUser.id = r.approverId
    ORDER BY r.createdAt DESC, r.id DESC;
  `);
  return res.recordset;
}

export async function findRareVaultByDonorId(
  donorId: string,
): Promise<RareDonorEncryptedRow | null> {
  const req = mainPool.request();
  req.input('DonorId', sql.UniqueIdentifier, donorId);
  const res = await req.query<RareDonorEncryptedRow>(`
    SELECT v.donorId, d.hoTen, v.nhomMauHiem, v.keyVersion,
      v.encryptedPhone, v.ivPhone, v.authTagPhone,
      v.encryptedAddress, v.ivAddress, v.authTagAddress
    FROM dbo.RareBloodVault v
    INNER JOIN dbo.Donors d ON d.id = v.donorId
    WHERE v.donorId = @DonorId;
  `);
  return res.recordset[0] ?? null;
}
