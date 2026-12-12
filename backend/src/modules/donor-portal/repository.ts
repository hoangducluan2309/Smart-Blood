import crypto from 'node:crypto';
import sql from 'mssql';

import { mainPool } from '../../config/database.js';
import { MEDICAL_THRESHOLDS } from '../../config/medical-thresholds.js';
import { AppError } from '../../shared/app-error.js';
import { buildOffsetClause } from '../../shared/pagination.js';
import type { BloodType, RhFactor, UserRole, UserStatus } from '../../types/domain.js';
import type { AdminUserListQuery, HistoryListQuery } from './schemas.js';

export interface AdminUserSummaryRow {
  id: string;
  email: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
  emailDaXacThuc: boolean;
  trangThai: UserStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserAuthRow {
  id: string;
  email: string;
  matKhauHash: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
  emailDaXacThuc: boolean;
  trangThai: UserStatus;
}

export interface DonorHistoryRow {
  historyId: string;
  ngayHien: Date;
  theTich: number;
  trangThai: string;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  maVachTuiMau: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  trangThaiTuiMau: string;
  tenBenhVienNhan: string | null;
}

export interface CertificateRow {
  historyId: string;
  ngayHien: Date;
  theTich: number;
  hoTen: string;
  cccd: string;
  ngaySinh: Date;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  maVachTuiMau: string;
}

export interface RawUserProfileRow {
  profileType: 'DONOR' | 'HOSPITAL' | 'NONE';
  donorId: string | null;
  cccd: string | null;
  hoTen: string | null;
  ngaySinh: Date | null;
  gioiTinh: string | null;
  soDienThoai: string | null;
  diaChi: string | null;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean | null;
  avatarUrl: string | null;
  hospitalId: string | null;
  tenBenhVien: string | null;
  benhVienDiaChi: string | null;
  benhVienSoDienThoai: string | null;
  diaChiBenhVien?: string | null;
  hotlineCapCuu?: string | null;
}

export interface RegisterDonorOptions {
  cccd: string;
  ngaySinh: string;
  email: string;
  matKhauHash: string;
  hoTen?: string;
  gioiTinh?: string;
  soDienThoai?: string;
  diaChi?: string;
  nhomMau?: string;
  rhFactor?: string;
  ip: string | null;
}

function bindRegisterInputs(req: sql.Request, opt: RegisterDonorOptions): void {
  req.input('CCCD', sql.Char(12), opt.cccd);
  req.input('NgaySinh', sql.Date, opt.ngaySinh);
  req.input('Email', sql.NVarChar(255), opt.email);
  req.input('MatKhauHash', sql.VarChar(255), opt.matKhauHash);
  req.input('HoTen', sql.NVarChar(150), opt.hoTen ?? null);
  req.input('GioiTinh', sql.NVarChar(10), opt.gioiTinh ?? null);
  req.input('SoDienThoai', sql.VarChar(15), opt.soDienThoai ?? null);
  req.input('DiaChi', sql.NVarChar(255), opt.diaChi ?? null);
  req.input('NhomMau', sql.VarChar(5), opt.nhomMau ?? null);
  req.input('RhFactor', sql.Char(1), opt.rhFactor ?? null);
  req.input('DiaChiIP', sql.VarChar(45), opt.ip);
}

export async function callRegisterDonorAccount(options: RegisterDonorOptions) {
  const req = mainPool.request();
  bindRegisterInputs(req, options);
  const res = await req.execute<{
    userId: string;
    donorId: string;
    email: string;
    trangThai: UserStatus;
  }>('dbo.usp_RegisterDonorAccount');
  return res.recordset[0]!;
}

export async function callActivateDonorAccount(options: {
  userId: string;
  cccd: string;
  ngaySinh: string;
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, options.userId);
  req.input('CCCD', sql.Char(12), options.cccd);
  req.input('NgaySinh', sql.Date, options.ngaySinh);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    userId: string;
    donorId: string;
    trangThai: UserStatus;
  }>('dbo.usp_ActivateDonorAccount');
  return res.recordset[0]!;
}

export async function findUserByEmailOrCccd(identifier: string): Promise<UserAuthRow | null> {
  const req = mainPool.request();
  req.input('Identifier', sql.NVarChar(255), identifier);
  const res = await req.query<UserAuthRow>(`
    SELECT TOP 1 u.id, u.email, u.matKhauHash, u.vaiTro, u.hospitalId,
      u.laNguoiPheDuyet, u.emailDaXacThuc, u.trangThai
    FROM dbo.Users u
    LEFT JOIN dbo.Donors d ON d.userId = u.id
    WHERE u.email = @Identifier OR d.cccd = @Identifier;
  `);
  return res.recordset[0] ?? null;
}

export async function findUserByEmail(email: string): Promise<UserAuthRow | null> {
  const req = mainPool.request();
  req.input('Email', sql.NVarChar(255), email);
  const res = await req.query<UserAuthRow>(`
    SELECT id, email, matKhauHash, vaiTro, hospitalId,
      laNguoiPheDuyet, emailDaXacThuc, trangThai
    FROM dbo.Users WHERE email = @Email;
  `);
  return res.recordset[0] ?? null;
}

export async function findUserById(userId: string): Promise<UserAuthRow | null> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, userId);
  const res = await req.query<UserAuthRow>(`
    SELECT id, email, matKhauHash, vaiTro, hospitalId,
      laNguoiPheDuyet, emailDaXacThuc, trangThai
    FROM dbo.Users WHERE id = @UserId;
  `);
  return res.recordset[0] ?? null;
}

export async function callUpdateUserPassword(options: {
  userId: string;
  matKhauHash: string;
  ip: string | null;
}): Promise<void> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, options.userId);
  req.input('MatKhauHash', sql.VarChar(255), options.matKhauHash);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  await req.execute('dbo.usp_UpdateUserPassword');
}

export async function callRecordAuthAudit(options: {
  userId: string | null;
  hanhDong: string;
  chiTiet: string;
  ip: string | null;
}): Promise<void> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, options.userId);
  req.input('HanhDong', sql.VarChar(60), options.hanhDong);
  req.input('ChiTiet', sql.NVarChar(2000), options.chiTiet);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  await req.execute('dbo.usp_WriteAuditLog');
}

async function queryDonorHistorySummary(userId: string): Promise<{
  total: number;
  totalVolumeMl: number;
  lastDonationDate: Date | null;
}> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, userId);
  const summaryRes = await req.query<{
    total: number;
    totalVolumeMl: number | null;
    lastDonationDate: Date | null;
  }>(`
    SELECT COUNT(*) AS total, SUM(dh.theTich) AS totalVolumeMl,
      MAX(dh.ngayHien) AS lastDonationDate
    FROM dbo.DonationHistory dh
    INNER JOIN dbo.Donors d ON d.id = dh.donorId
    WHERE d.userId = @UserId AND dh.trangThai = 'HOAN_THANH';
  `);
  const summary = summaryRes.recordset[0];
  return {
    total: summary?.total ?? 0,
    totalVolumeMl: summary?.totalVolumeMl ?? 0,
    lastDonationDate: summary?.lastDonationDate ?? null,
  };
}

async function fetchDonorHistoryRows(options: {
  userId: string;
  query: HistoryListQuery;
}): Promise<DonorHistoryRow[]> {
  const limitClause = buildOffsetClause(options.query.page, options.query.limit);
  const dir = options.query.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const dataReq = mainPool.request();
  dataReq.input('UserId', sql.UniqueIdentifier, options.userId);
  const rowsRes = await dataReq.query<DonorHistoryRow>(`
    SELECT dh.id AS historyId, dh.ngayHien, dh.theTich, dh.trangThai,
      e.maSuKien, e.tenSuKien, e.diaDiem, b.maVachTuiMau,
      b.nhomMau, b.rhFactor, b.trangThai AS trangThaiTuiMau,
      h.tenBenhVien AS tenBenhVienNhan
    FROM dbo.DonationHistory dh
    INNER JOIN dbo.Donors d ON d.id = dh.donorId
    INNER JOIN dbo.DonorCheckIns c ON c.id = dh.checkInId
    INNER JOIN dbo.DonationEvents e ON e.id = c.eventId
    INNER JOIN dbo.BloodBags b ON b.id = dh.bloodBagId
    LEFT JOIN dbo.Hospitals h
      ON h.id = b.destinationHospitalId AND b.trangThai = 'HOSPITAL_RECEIVED'
    WHERE d.userId = @UserId
    ORDER BY dh.ngayHien ${dir} ${limitClause};
  `);
  return rowsRes.recordset;
}

export async function queryDonorHistory(options: {
  userId: string;
  query: HistoryListQuery;
}): Promise<{
  rows: DonorHistoryRow[];
  total: number;
  totalVolumeMl: number;
  lastDonationDate: Date | null;
}> {
  const summary = await queryDonorHistorySummary(options.userId);
  const rows = await fetchDonorHistoryRows(options);
  return { rows, ...summary };
}

export async function findDonorCertificateRecord(options: {
  historyId: string;
  userId: string;
}): Promise<CertificateRow | null> {
  const req = mainPool.request();
  req.input('HistoryId', sql.UniqueIdentifier, options.historyId);
  req.input('UserId', sql.UniqueIdentifier, options.userId);

  const res = await req.query<CertificateRow>(`
    SELECT dh.id AS historyId, dh.ngayHien, dh.theTich,
      d.hoTen, d.cccd, d.ngaySinh, b.nhomMau, b.rhFactor,
      e.maSuKien, e.tenSuKien, e.diaDiem, b.maVachTuiMau
    FROM dbo.DonationHistory dh
    INNER JOIN dbo.Donors d ON d.id = dh.donorId
    INNER JOIN dbo.DonorCheckIns c ON c.id = dh.checkInId
    INNER JOIN dbo.DonationEvents e ON e.id = c.eventId
    INNER JOIN dbo.BloodBags b ON b.id = dh.bloodBagId
    WHERE dh.id = @HistoryId
      AND d.userId = @UserId
      AND dh.trangThai = 'HOAN_THANH';
  `);
  return res.recordset[0] ?? null;
}

export interface AdminUserStats {
  totalUsers: number;
  activeUsers: number;
  lockedUsers: number;
  approverUsers: number;
  adminUsers: number;
  redCrossUsers: number;
  hospitalUsers: number;
  donorUsers: number;
}

export async function queryAdminUsers(query: AdminUserListQuery): Promise<{
  rows: AdminUserSummaryRow[];
  total: number;
}> {
  const limitClause = buildOffsetClause(query.page, query.limit);
  const req = mainPool.request();
  req.input('VaiTro', sql.VarChar(30), query.vaiTro ?? null);
  req.input('TrangThai', sql.VarChar(20), query.trangThai ?? null);
  req.input(
    'LaNguoiPheDuyet',
    sql.Bit,
    query.laNguoiPheDuyet !== undefined ? (query.laNguoiPheDuyet ? 1 : 0) : null,
  );
  req.input('Search', sql.NVarChar(100), query.q ? `%${query.q}%` : null);

  const res = await req.query<AdminUserSummaryRow & { totalCount: number }>(`
    SELECT id, email, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc,
      trangThai, createdAt, updatedAt, COUNT(*) OVER() AS totalCount
    FROM dbo.Users
    WHERE (@VaiTro IS NULL OR vaiTro = @VaiTro)
      AND (@TrangThai IS NULL OR trangThai = @TrangThai)
      AND (@LaNguoiPheDuyet IS NULL OR laNguoiPheDuyet = @LaNguoiPheDuyet)
      AND (@Search IS NULL OR email LIKE @Search)
    ORDER BY createdAt DESC ${limitClause};
  `);
  const total = res.recordset[0]?.totalCount ?? 0;
  const rows = res.recordset.map(({ totalCount: _count, ...user }) => user);
  return { rows, total };
}

export async function queryAdminUserStats(): Promise<AdminUserStats> {
  const req = mainPool.request();
  const res = await req.query<AdminUserStats>(`
    SELECT
      COUNT(*) AS totalUsers,
      SUM(CASE WHEN trangThai = 'ACTIVE' THEN 1 ELSE 0 END) AS activeUsers,
      SUM(CASE WHEN trangThai = 'LOCKED' THEN 1 ELSE 0 END) AS lockedUsers,
      SUM(CASE WHEN laNguoiPheDuyet = 1 THEN 1 ELSE 0 END) AS approverUsers,
      SUM(CASE WHEN vaiTro = 'ADMIN' THEN 1 ELSE 0 END) AS adminUsers,
      SUM(CASE WHEN vaiTro = 'RED_CROSS_STAFF' THEN 1 ELSE 0 END) AS redCrossUsers,
      SUM(CASE WHEN vaiTro = 'HOSPITAL_STAFF' THEN 1 ELSE 0 END) AS hospitalUsers,
      SUM(CASE WHEN vaiTro = 'REGISTERED_DONOR' THEN 1 ELSE 0 END) AS donorUsers
    FROM dbo.Users;
  `);
  const row = res.recordset[0];
  return {
    totalUsers: Number(row?.totalUsers ?? 0),
    activeUsers: Number(row?.activeUsers ?? 0),
    lockedUsers: Number(row?.lockedUsers ?? 0),
    approverUsers: Number(row?.approverUsers ?? 0),
    adminUsers: Number(row?.adminUsers ?? 0),
    redCrossUsers: Number(row?.redCrossUsers ?? 0),
    hospitalUsers: Number(row?.hospitalUsers ?? 0),
    donorUsers: Number(row?.donorUsers ?? 0),
  };
}

export async function callAdminCreateUser(options: {
  adminId: string;
  email: string;
  matKhauHash: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
  ip: string | null;
}): Promise<AdminUserSummaryRow> {
  const req = mainPool.request();
  req.input('AdminId', sql.UniqueIdentifier, options.adminId);
  req.input('Email', sql.NVarChar(255), options.email);
  req.input('MatKhauHash', sql.VarChar(255), options.matKhauHash);
  req.input('VaiTro', sql.VarChar(30), options.vaiTro);
  req.input('HospitalId', sql.UniqueIdentifier, options.hospitalId);
  req.input('LaNguoiPheDuyet', sql.Bit, options.laNguoiPheDuyet ? 1 : 0);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<AdminUserSummaryRow>('dbo.usp_AdminCreateUser');
  return res.recordset[0]!;
}

export async function callAdminUpdateUserRole(options: {
  adminId: string;
  targetUserId: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
  ip: string | null;
}): Promise<AdminUserSummaryRow> {
  const req = mainPool.request();
  req.input('AdminId', sql.UniqueIdentifier, options.adminId);
  req.input('TargetUserId', sql.UniqueIdentifier, options.targetUserId);
  req.input('VaiTro', sql.VarChar(30), options.vaiTro);
  req.input('HospitalId', sql.UniqueIdentifier, options.hospitalId);
  req.input('LaNguoiPheDuyet', sql.Bit, options.laNguoiPheDuyet ? 1 : 0);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<AdminUserSummaryRow>('dbo.usp_AdminUpdateUserRole');
  return res.recordset[0]!;
}

export async function callAdminUpdateUserStatus(options: {
  adminId: string;
  targetUserId: string;
  trangThai: 'ACTIVE' | 'LOCKED';
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('AdminId', sql.UniqueIdentifier, options.adminId);
  req.input('TargetUserId', sql.UniqueIdentifier, options.targetUserId);
  req.input('TrangThai', sql.VarChar(20), options.trangThai);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<{
    id: string;
    email: string;
    vaiTro: UserRole;
    hospitalId: string | null;
    laNguoiPheDuyet: boolean;
    emailDaXacThuc: boolean;
    trangThai: UserStatus;
  }>('dbo.usp_AdminUpdateUserStatus');
  return res.recordset[0]!;
}

export async function queryUserProfile(userId: string): Promise<RawUserProfileRow | null> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, userId);
  const res = await req.execute<RawUserProfileRow>('dbo.usp_GetDonorProfile');
  return res.recordset[0] ?? null;
}

export async function callUpdateDonorProfile(options: {
  userId: string;
  hoTen?: string;
  soDienThoai?: string;
  diaChi?: string;
  avatarUrl?: string | null;
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, options.userId);
  req.input('HoTen', sql.NVarChar(150), options.hoTen ?? null);
  req.input('SoDienThoai', sql.VarChar(15), options.soDienThoai ?? null);
  req.input('DiaChi', sql.NVarChar(300), options.diaChi ?? null);
  req.input('AvatarUrl', sql.NVarChar(sql.MAX), options.avatarUrl ?? null);
  req.input('ClearAvatar', sql.Bit, options.avatarUrl === null ? 1 : 0);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<{
    donorId: string;
    soDienThoai: string | null;
    diaChi: string | null;
    laNhomMauHiem: boolean;
  }>('dbo.usp_UpdateDonorProfile');
  return res.recordset[0]!;
}

export async function queryMyRegistrations(userId: string): Promise<any[]> {
  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, userId);
  const result = await req.query(`
    SELECT 
      c.id, c.eventId, c.donorId, e.maSuKien, e.tenSuKien, e.diaDiem, e.ngayToChuc,
      e.gioBatDau, e.gioKetThuc, c.stt, c.luongMauDangKy, c.khaiBaoSucKhoe,
      c.buocHienTai, c.lyDoTamHoan,
      ISNULL(c.trangThaiDuyet, 'DA_DUYET') AS trangThaiDuyet,
      c.nguoiDuyet, c.thoiGianDuyet, c.ghiChuDuyet, c.thoiGianCheckIn,
      b.trangThai AS bloodBagStatus, b.maVachTuiMau, b.theTich AS theTichThucTe
    FROM dbo.DonorCheckIns c
    JOIN dbo.Donors d ON c.donorId = d.id
    JOIN dbo.DonationEvents e ON c.eventId = e.id
    LEFT JOIN dbo.BloodBags b ON b.checkInId = c.id
    WHERE d.userId = @UserId
    ORDER BY c.thoiGianCheckIn DESC;
  `);
  return result.recordset;
}

export async function insertDonorScheduleRegistration(options: {
  userId: string;
  eventId: string;
  luongMauDangKy: number;
  khaiBaoSucKhoe?: string;
}): Promise<any> {
  const trackingToken = crypto.randomBytes(24).toString('hex');
  const healthNote = options.khaiBaoSucKhoe?.trim() || 'Sức khỏe bình thường';

  const req = mainPool.request();
  req.input('UserId', sql.UniqueIdentifier, options.userId);
  req.input('EventId', sql.UniqueIdentifier, options.eventId);
  req.input('LuongMauDangKy', sql.Int, options.luongMauDangKy);
  req.input('KhaiBaoSucKhoe', sql.NVarChar(1000), healthNote);
  req.input('TrackingToken', sql.VarChar(128), trackingToken);
  req.input('MinIntervalDays', sql.Int, MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS);

  const result = await req.query<{
    outcome:
      | 'OK'
      | 'NO_DONOR'
      | 'NO_EVENT'
      | 'EVENT_INACTIVE'
      | 'EVENT_EXPIRED'
      | 'ALREADY_REGISTERED'
      | 'DONATION_INTERVAL_NOT_MET';
    daysSinceLastDonation?: number | null;
    id?: string;
    eventId?: string;
    maSuKien?: string;
    tenSuKien?: string;
    diaDiem?: string;
    ngayToChuc?: Date;
    stt?: number;
    luongMauDangKy?: number;
    khaiBaoSucKhoe?: string;
    buocHienTai?: string;
    trangThaiDuyet?: string;
    thoiGianCheckIn?: Date;
  }>(`
    SET NOCOUNT ON;

    DECLARE @DonorId UNIQUEIDENTIFIER = (SELECT TOP 1 id FROM dbo.Donors WHERE userId = @UserId);
    IF @DonorId IS NULL
    BEGIN
      SELECT 'NO_DONOR' AS outcome;
      RETURN;
    END

    DECLARE @DaysSinceLastDonation INT = (
      SELECT DATEDIFF(DAY, MAX(ngayHien), SYSUTCDATETIME())
      FROM dbo.DonationHistory
      WHERE donorId = @DonorId
    );
    IF @DaysSinceLastDonation IS NOT NULL AND @DaysSinceLastDonation < @MinIntervalDays
    BEGIN
      SELECT 'DONATION_INTERVAL_NOT_MET' AS outcome, @DaysSinceLastDonation AS daysSinceLastDonation;
      RETURN;
    END

    DECLARE @EventStatus VARCHAR(20), @EventDate DATE, @EventEndTime TIME(0);
    SELECT TOP 1
      @EventStatus = trangThai,
      @EventDate = ngayToChuc,
      @EventEndTime = gioKetThuc
    FROM dbo.DonationEvents
    WHERE id = @EventId;

    IF @EventStatus IS NULL
    BEGIN
      SELECT 'NO_EVENT' AS outcome;
      RETURN;
    END
    IF @EventStatus = 'CANCELLED'
    BEGIN
      SELECT 'EVENT_INACTIVE' AS outcome;
      RETURN;
    END
    IF DATEADD(SECOND, DATEDIFF(SECOND, 0, ISNULL(@EventEndTime, CAST('23:59:59' AS TIME(0)))), CAST(@EventDate AS DATETIME2(0)))
       < DATEADD(HOUR, 7, SYSUTCDATETIME())
    BEGIN
      SELECT 'EVENT_EXPIRED' AS outcome;
      RETURN;
    END

    IF EXISTS (SELECT 1 FROM dbo.DonorCheckIns WHERE eventId = @EventId AND donorId = @DonorId)
    BEGIN
      SELECT 'ALREADY_REGISTERED' AS outcome;
      RETURN;
    END

    DECLARE @NextStt INT = (SELECT ISNULL(MAX(stt), 0) + 1 FROM dbo.DonorCheckIns WHERE eventId = @EventId);
    DECLARE @CheckInId UNIQUEIDENTIFIER = NEWID();

    INSERT INTO dbo.DonorCheckIns (
      id, eventId, donorId, stt, clientRequestId, thoiGianCheckIn, luongMauDangKy,
      daDongYXuLyDuLieu, khaiBaoSucKhoe, buocHienTai, trackingToken, trangThaiDuyet, updatedAt
    ) VALUES (
      @CheckInId, @EventId, @DonorId, @NextStt, NEWID(), SYSUTCDATETIME(), @LuongMauDangKy,
      1, @KhaiBaoSucKhoe, 'CHO_KHAM', @TrackingToken, 'CHO_DUYET', SYSUTCDATETIME()
    );

    SELECT
      'OK' AS outcome,
      c.id, c.eventId, e.maSuKien, e.tenSuKien, e.diaDiem, e.ngayToChuc,
      c.stt, c.luongMauDangKy, c.khaiBaoSucKhoe, c.buocHienTai, c.trangThaiDuyet, c.thoiGianCheckIn
    FROM dbo.DonorCheckIns c
    JOIN dbo.DonationEvents e ON c.eventId = e.id
    WHERE c.id = @CheckInId;
  `);

  const row = result.recordset[0];
  if (!row || row.outcome === 'NO_DONOR') {
    throw new AppError({
      message: 'Không tìm thấy hồ sơ người hiến máu tương ứng với tài khoản.',
      statusCode: 404,
      code: 'DONOR_PROFILE_NOT_FOUND',
    });
  }
  if (row.outcome === 'NO_EVENT') {
    throw new AppError({
      message: 'Không tìm thấy chiến dịch hiến máu đã chọn.',
      statusCode: 404,
      code: 'EVENT_NOT_FOUND',
    });
  }
  if (row.outcome === 'EVENT_INACTIVE') {
    throw new AppError({
      message: 'Chiến dịch này đã bị hủy, không thể đăng ký.',
      statusCode: 409,
      code: 'EVENT_NOT_ACTIVE',
    });
  }
  if (row.outcome === 'EVENT_EXPIRED') {
    throw new AppError({
      message: 'Chiến dịch hiến máu này đã quá thời gian đăng ký.',
      statusCode: 409,
      code: 'EVENT_EXPIRED',
    });
  }
  if (row.outcome === 'ALREADY_REGISTERED') {
    throw new AppError({
      message: 'Bạn đã đăng ký tham gia chiến dịch hiến máu này rồi.',
      statusCode: 409,
      code: 'ALREADY_REGISTERED',
    });
  }
  if (row.outcome === 'DONATION_INTERVAL_NOT_MET') {
    const daysSinceLastDonation = row.daysSinceLastDonation ?? 0;
    const daysRemaining = Math.max(
      1,
      MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS - daysSinceLastDonation,
    );
    throw new AppError({
      message: `Bạn mới hiến máu ${daysSinceLastDonation} ngày trước. Cần đủ ${MEDICAL_THRESHOLDS.MIN_DONATION_INTERVAL_DAYS} ngày mới được đăng ký hiến máu (còn ${daysRemaining} ngày).`,
      statusCode: 409,
      code: 'DONATION_INTERVAL_NOT_MET',
    });
  }

  return {
    id: row.id,
    eventId: row.eventId,
    maSuKien: row.maSuKien,
    tenSuKien: row.tenSuKien,
    diaDiem: row.diaDiem,
    ngayToChuc: row.ngayToChuc,
    stt: row.stt,
    luongMauDangKy: row.luongMauDangKy,
    khaiBaoSucKhoe: row.khaiBaoSucKhoe,
    buocHienTai: row.buocHienTai ?? 'CHO_KHAM',
    trangThaiDuyet: row.trangThaiDuyet,
    thoiGianCheckIn: row.thoiGianCheckIn,
  };
}
