import sql from 'mssql';

import { mainPool } from '../../config/database.js';
import { buildOffsetClause, type PaginationLimitOption } from '../../shared/pagination.js';
import type { EventStatus } from '../../types/domain.js';
import type { CreateEventInput, ListEventsQuery, UpdateEventInput } from './schemas.js';

export interface EventRow {
  id: string;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  diaChiChiTiet: string | null;
  ngayToChuc: Date;
  gioBatDau: string;
  gioKetThuc: string;
  chiTieuSoLuong: number;
  soLuongThucTe: number;
  qrCodeUrl: string | null;
  ghiChu: string | null;
  trangThai: EventStatus;
  createdAt: Date;
}

export interface EventProgressRow {
  id: string;
  maSuKien: string;
  tenSuKien: string;
  chiTieuSoLuong: number;
  soLuongThucTe: number;
  soLuongDangKy: number;
  trangThai: EventStatus;
}

const EVENT_WHERE_CLAUSE = `
  WHERE (@TrangThai IS NULL OR trangThai = @TrangThai)
    AND (@Search IS NULL OR tenSuKien LIKE @Search
      OR diaDiem LIKE @Search OR maSuKien LIKE @Search)
`;

function bindEventFilterParams(req: sql.Request, query: ListEventsQuery): void {
  req.input('TrangThai', sql.VarChar(20), query.trangThai ?? null);
  req.input('Search', sql.NVarChar(100), query.search ? `%${query.search}%` : null);
}

function bindEventPayloadInputs(req: sql.Request, input: CreateEventInput, ip: string | null): void {
  req.input('TenSuKien', sql.NVarChar(200), input.tenSuKien);
  req.input('DiaDiem', sql.NVarChar(200), input.diaDiem);
  req.input('DiaChiChiTiet', sql.NVarChar(300), input.diaChiChiTiet ?? null);
  req.input('NgayToChuc', sql.Date, input.ngayToChuc);
  req.input('GioBatDau', sql.VarChar(8), input.gioBatDau);
  req.input('GioKetThuc', sql.VarChar(8), input.gioKetThuc);
  req.input('ChiTieuSoLuong', sql.Int, input.chiTieuSoLuong);
  req.input('GhiChu', sql.NVarChar(500), input.ghiChu ?? null);
  req.input('DiaChiIP', sql.VarChar(45), ip);
}

export async function insertDonationEvent(options: {
  input: CreateEventInput;
  createdBy: string;
  ip: string | null;
}): Promise<EventRow> {
  const { input, createdBy, ip } = options;
  const req = mainPool.request();
  bindEventPayloadInputs(req, input, ip);
  req.input('CreatedBy', sql.UniqueIdentifier, createdBy);
  const result = await req.execute<EventRow>('dbo.usp_CreateDonationEvent');
  return result.recordset[0]!;
}

export async function updateDonationEvent(options: {
  eventId: string;
  input: UpdateEventInput;
  updatedBy: string;
  ip: string | null;
}): Promise<EventRow> {
  const { eventId, input, updatedBy, ip } = options;
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, eventId);
  bindEventPayloadInputs(req, input, ip);
  req.input('UpdatedBy', sql.UniqueIdentifier, updatedBy);
  const result = await req.execute<EventRow>('dbo.usp_UpdateDonationEvent');
  return result.recordset[0]!;
}

export async function deleteDonationEvent(options: {
  eventId: string;
  deletedBy: string;
  ip: string | null;
}): Promise<{ id: string; maSuKien: string; tenSuKien: string }> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, options.eventId);
  req.input('DeletedBy', sql.UniqueIdentifier, options.deletedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const result = await req.execute<{ id: string; maSuKien: string; tenSuKien: string }>(
    'dbo.usp_DeleteDonationEvent',
  );
  return result.recordset[0]!;
}

export async function queryEvents(query: ListEventsQuery): Promise<{
  rows: EventRow[];
  total: number;
}> {
  const countReq = mainPool.request();
  bindEventFilterParams(countReq, query);
  const countResult = await countReq.query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM dbo.DonationEvents ${EVENT_WHERE_CLAUSE};`,
  );

  const sortByCol = query.sortBy === 'ngayToChuc' ? 'ngayToChuc' : 'createdAt';
  const orderDir = query.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderByClause =
    sortByCol === 'createdAt'
      ? `ORDER BY createdAt ${orderDir}, ngayToChuc DESC`
      : `ORDER BY ngayToChuc ${orderDir}, createdAt DESC`;
  const limitClause = buildOffsetClause(query.page, query.limit);
  const dataReq = mainPool.request();
  bindEventFilterParams(dataReq, query);
  const rowsResult = await dataReq.query<EventRow>(`
    SELECT id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc,
      CONVERT(VARCHAR(8), gioBatDau, 108) AS gioBatDau,
      CONVERT(VARCHAR(8), gioKetThuc, 108) AS gioKetThuc,
      chiTieuSoLuong, soLuongThucTe, qrCodeUrl, ghiChu, trangThai, createdAt
    FROM dbo.DonationEvents ${EVENT_WHERE_CLAUSE}
    ${orderByClause} ${limitClause};
  `);
  return { rows: rowsResult.recordset, total: countResult.recordset[0]?.total ?? 0 };
}

export async function queryPublicEvents(): Promise<EventRow[]> {
  const req = mainPool.request();
  const rowsResult = await req.query<EventRow>(`
    SELECT id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc,
      CONVERT(VARCHAR(8), gioBatDau, 108) AS gioBatDau,
      CONVERT(VARCHAR(8), gioKetThuc, 108) AS gioKetThuc,
      chiTieuSoLuong, soLuongThucTe, qrCodeUrl, ghiChu, trangThai, createdAt
    FROM dbo.DonationEvents
    WHERE trangThai IN ('ACTIVE', 'UPCOMING')
    ORDER BY CASE WHEN trangThai = 'ACTIVE' THEN 0 ELSE 1 END, createdAt DESC;
  `);
  return rowsResult.recordset;
}

export async function findEventById(eventId: string): Promise<EventRow | null> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, eventId);
  const result = await req.query<EventRow>(`
    SELECT id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc,
      CONVERT(VARCHAR(8), gioBatDau, 108) AS gioBatDau,
      CONVERT(VARCHAR(8), gioKetThuc, 108) AS gioKetThuc,
      chiTieuSoLuong, soLuongThucTe, qrCodeUrl, ghiChu, trangThai, createdAt
    FROM dbo.DonationEvents WHERE id = @EventId;
  `);
  return result.recordset[0] ?? null;
}

export async function findEventProgress(eventId: string): Promise<EventProgressRow | null> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, eventId);
  const result = await req.query<EventProgressRow>(`
    SELECT e.id, e.maSuKien, e.tenSuKien, e.chiTieuSoLuong,
      e.soLuongThucTe, e.trangThai, COUNT(c.id) AS soLuongDangKy
    FROM dbo.DonationEvents e
    LEFT JOIN dbo.DonorCheckIns c ON c.eventId = e.id
    WHERE e.id = @EventId
    GROUP BY e.id, e.maSuKien, e.tenSuKien,
      e.chiTieuSoLuong, e.soLuongThucTe, e.trangThai;
  `);
  return result.recordset[0] ?? null;
}

export async function changeEventStatus(options: {
  eventId: string;
  trangThai: EventStatus;
  updatedBy: string;
  ip: string | null;
}): Promise<{ id: string; maSuKien: string; trangThai: EventStatus; updatedAt: Date }> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, options.eventId);
  req.input('TrangThai', sql.VarChar(20), options.trangThai);
  req.input('UpdatedBy', sql.UniqueIdentifier, options.updatedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const result = await req.execute<{
    id: string;
    maSuKien: string;
    trangThai: EventStatus;
    updatedAt: Date;
  }>('dbo.usp_UpdateDonationEventStatus');
  return result.recordset[0]!;
}

export interface DonorRegistrationRow {
  id: string;
  eventId: string;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  ngayToChuc: Date;
  donorId: string;
  stt: number;
  thoiGianCheckIn: Date;
  luongMauDangKy: number;
  khaiBaoSucKhoe: string | null;
  buocHienTai: string;
  lyDoTamHoan: string | null;
  hoTen: string;
  cccd: string;
  soDienThoai: string | null;
  nhomMau: string | null;
  rhFactor: string | null;
  trangThaiDuyet: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
  nguoiDuyet: string | null;
  thoiGianDuyet: Date | null;
  ghiChuDuyet: string | null;
  soNgayTuLanHienTruoc: number | null;
  hopLe84Ngay: boolean;
}

export async function queryDonorRegistrations(query: {
  page: number;
  limit: PaginationLimitOption;
  eventId?: string;
  trangThaiDuyet?: string;
  search?: string;
}): Promise<{ rows: DonorRegistrationRow[]; total: number }> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, query.eventId ?? null);
  req.input(
    'TrangThaiDuyet',
    sql.VarChar(20),
    query.trangThaiDuyet && query.trangThaiDuyet !== 'ALL' ? query.trangThaiDuyet : null,
  );
  req.input('Search', sql.NVarChar(100), query.search ? `%${query.search}%` : null);

  const whereClause = `
    WHERE (@EventId IS NULL OR c.eventId = @EventId)
      AND (@TrangThaiDuyet IS NULL OR ISNULL(c.trangThaiDuyet, 'DA_DUYET') = @TrangThaiDuyet)
      AND (@Search IS NULL OR d.hoTen LIKE @Search OR d.cccd LIKE @Search OR d.soDienThoai LIKE @Search OR e.tenSuKien LIKE @Search)
  `;

  const countRes = await req.query<{ total: number }>(`
    SELECT COUNT(*) AS total
    FROM dbo.DonorCheckIns c
    JOIN dbo.DonationEvents e ON c.eventId = e.id
    JOIN dbo.Donors d ON c.donorId = d.id
    ${whereClause};
  `);
  const total = countRes.recordset[0]?.total ?? 0;

  const dataReq = mainPool.request();
  dataReq.input('EventId', sql.UniqueIdentifier, query.eventId ?? null);
  dataReq.input(
    'TrangThaiDuyet',
    sql.VarChar(20),
    query.trangThaiDuyet && query.trangThaiDuyet !== 'ALL' ? query.trangThaiDuyet : null,
  );
  dataReq.input('Search', sql.NVarChar(100), query.search ? `%${query.search}%` : null);
  const limitClause = buildOffsetClause(query.page, query.limit);

  const dataRes = await dataReq.query<any>(`
    SELECT
      c.id, c.eventId, e.maSuKien, e.tenSuKien, e.diaDiem, e.ngayToChuc,
      c.donorId, c.stt, c.thoiGianCheckIn, c.luongMauDangKy, c.khaiBaoSucKhoe,
      c.buocHienTai, c.lyDoTamHoan,
      d.hoTen, d.cccd, d.soDienThoai, d.nhomMau, d.rhFactor,
      ISNULL(c.trangThaiDuyet, 'DA_DUYET') AS trangThaiDuyet,
      c.nguoiDuyet, c.thoiGianDuyet, c.ghiChuDuyet,
      DATEDIFF(day, (SELECT MAX(h.ngayHien) FROM dbo.DonationHistory h WHERE h.donorId = c.donorId), SYSUTCDATETIME()) AS soNgayTuLanHienTruoc
    FROM dbo.DonorCheckIns c
    JOIN dbo.DonationEvents e ON c.eventId = e.id
    JOIN dbo.Donors d ON c.donorId = d.id
    ${whereClause}
    ORDER BY CASE WHEN ISNULL(c.trangThaiDuyet, 'DA_DUYET') = 'CHO_DUYET' THEN 0 ELSE 1 END, c.thoiGianCheckIn DESC
    ${limitClause};
  `);

  const rows = dataRes.recordset.map((r: any) => ({
    ...r,
    hopLe84Ngay: r.soNgayTuLanHienTruoc === null || r.soNgayTuLanHienTruoc >= 84,
  }));

  return { rows, total };
}

export interface DisplayQueueRow {
  stt: number;
  buocHienTai: string;
  updatedAt: string;
}

export interface ApprovedCheckInMeta {
  checkInId: string;
  eventId: string;
  stt: number;
  buocHienTai: string;
}

export async function queryDisplayQueue(eventId: string): Promise<DisplayQueueRow[]> {
  const req = mainPool.request();
  req.input('EventId', sql.UniqueIdentifier, eventId);
  const result = await req.query<DisplayQueueRow>(`
    SELECT TOP 36
      stt,
      buocHienTai,
      CONVERT(VARCHAR(8), DATEADD(HOUR, 7, ISNULL(updatedAt, thoiGianCheckIn)), 108) AS updatedAt
    FROM dbo.DonorCheckIns
    WHERE eventId = @EventId
      AND ISNULL(trangThaiDuyet, 'DA_DUYET') = 'DA_DUYET'
    ORDER BY ISNULL(updatedAt, thoiGianCheckIn) DESC, stt DESC;
  `);
  return result.recordset;
}

export async function updateRegistrationApproval(options: {
  checkInId: string;
  trangThaiDuyet: 'DA_DUYET' | 'TU_CHOI';
  nguoiDuyet: string;
  ghiChuDuyet?: string;
}): Promise<{ id: string; trangThaiDuyet: string; approvedMeta?: ApprovedCheckInMeta }> {
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, options.checkInId);
  req.input('TrangThaiDuyet', sql.VarChar(20), options.trangThaiDuyet);
  req.input('NguoiDuyet', sql.NVarChar(100), options.nguoiDuyet);
  req.input('GhiChuDuyet', sql.NVarChar(255), options.ghiChuDuyet ?? null);

  const result = await req.query<ApprovedCheckInMeta>(`
    UPDATE dbo.DonorCheckIns
    SET trangThaiDuyet = @TrangThaiDuyet,
        nguoiDuyet = @NguoiDuyet,
        thoiGianDuyet = SYSUTCDATETIME(),
        ghiChuDuyet = @GhiChuDuyet,
        updatedAt = SYSUTCDATETIME()
    OUTPUT inserted.id AS checkInId, inserted.eventId, inserted.stt, inserted.buocHienTai
    WHERE id = @CheckInId;
  `);
  return {
    id: options.checkInId,
    trangThaiDuyet: options.trangThaiDuyet,
    approvedMeta: result.recordset[0],
  };
}

export async function bulkApproveRegistrations(options: {
  checkInIds?: string[];
  eventId?: string;
  nguoiDuyet: string;
}): Promise<{ approvedCount: number; approvedRows: ApprovedCheckInMeta[] }> {
  const req = mainPool.request();
  req.input('NguoiDuyet', sql.NVarChar(100), options.nguoiDuyet);
  req.input('EventId', sql.UniqueIdentifier, options.eventId ?? null);

  let query = `
    UPDATE dbo.DonorCheckIns
    SET trangThaiDuyet = 'DA_DUYET',
        nguoiDuyet = @NguoiDuyet,
        thoiGianDuyet = SYSUTCDATETIME(),
        updatedAt = SYSUTCDATETIME()
    OUTPUT inserted.id AS checkInId, inserted.eventId, inserted.stt, inserted.buocHienTai
    WHERE ISNULL(trangThaiDuyet, 'DA_DUYET') = 'CHO_DUYET'
  `;
  if (options.eventId) {
    query += ` AND eventId = @EventId`;
  }
  if (options.checkInIds && options.checkInIds.length > 0) {
    const ids = options.checkInIds.map((id) => `'${id}'`).join(',');
    query += ` AND id IN (${ids})`;
  }

  const result = await req.query<ApprovedCheckInMeta>(query);
  return {
    approvedCount: result.recordset.length,
    approvedRows: result.recordset,
  };
}
