import sql from 'mssql';

import { mainPool, priorityPool } from '../../config/database.js';
import { AppError } from '../../shared/app-error.js';
import { memoryStore } from '../../shared/memory-store.js';
import { buildOffsetClause } from '../../shared/pagination.js';
import type { BloodType, RhFactor } from '../../types/domain.js';
import { getEmergencySchemaCapabilities } from './schema-bootstrap.js';
import type {
  DispatchBloodBagsInput,
  DispatchBloodItemInput,
  DispatchSingleBloodBagInput,
  EmergencyAlertInput,
  ListDispatchesQuery,
  UpdateDispatchInput,
  VerifyAndReceiveInput,
} from './schemas.js';

const DISPATCH_WHERE = `
  WHERE (
      @HospitalId IS NULL
      OR d.hospitalId = @HospitalId
      OR EXISTS (
        SELECT 1
        FROM dbo.Users dispatchingUser
        WHERE dispatchingUser.id = d.dispatchedBy
          AND dispatchingUser.hospitalId = @HospitalId
      )
    )
    AND (@TrangThaiGiao IS NULL OR d.trangThaiGiao = @TrangThaiGiao)
`;

function bindDispatchInputs(
  req: sql.Request,
  options: { hospitalId: string | null; query: ListDispatchesQuery },
): void {
  req.input('HospitalId', sql.UniqueIdentifier, options.hospitalId);
  req.input('TrangThaiGiao', sql.VarChar(20), options.query.trangThaiGiao ?? null);
}

export async function callCreateEmergencyRequest(options: {
  requesterUserId: string;
  hospitalId: string;
  input: EmergencyAlertInput;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('RequesterUserId', sql.UniqueIdentifier, options.requesterUserId);
  req.input('HospitalId', sql.UniqueIdentifier, options.hospitalId);
  req.input('MaBenhAn', sql.NVarChar(50), options.input.patientCaseId);
  req.input('NhomMauCan', sql.VarChar(2), options.input.bloodType);
  req.input('RhFactor', sql.Char(1), options.input.rhFactor);
  req.input('SoLuongTui', sql.Int, options.input.unitsNeeded);
  req.input('MucDoKhan', sql.VarChar(20), options.input.urgencyLevel);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    id: string;
    hospitalId: string;
    tenBenhVien: string;
    maBenhAn: string;
    nhomMauCan: BloodType;
    rhFactor: RhFactor;
    soLuongTui: number;
    mucDoKhan: string;
    trangThaiXuLy: string;
    createdAt: Date;
  }>('dbo.usp_CreateEmergencyRequest');
  return res.recordset[0]!;
}

interface FallbackEmergencyResponse {
  phanHoiKhoMau: 'CON_MAU' | 'HET_MAU';
  ghiChuPhanHoi: string | null;
  thoiGianPhanHoi: Date;
  nguoiPhanHoiEmail: string | null;
}

const FALLBACK_SOS_TTL_SECONDS = 7 * 24 * 3600;

function getFallbackResponse(emergencyId: string): FallbackEmergencyResponse | null {
  return memoryStore.get<FallbackEmergencyResponse>(`sos:response:${emergencyId.toLowerCase()}`);
}

function getFallbackEscalatedAt(emergencyId: string): Date | null {
  return memoryStore.get<Date>(`sos:escalated:${emergencyId.toLowerCase()}`);
}

export async function findEmergencyAckStatus(emergencyId: string): Promise<{
  id: string;
  hospitalId: string;
  tenBenhVien: string;
  maBenhAn: string;
  nhomMauCan: BloodType;
  rhFactor: RhFactor;
  soLuongTui: number;
  mucDoKhan: string;
  trangThaiXuLy: string;
  thoiGianXacNhan: Date | null;
  phanHoiKhoMau: 'CON_MAU' | 'HET_MAU' | null;
  thoiGianBaoLanhDao: Date | null;
  createdAt: Date;
} | null> {
  const caps = await getEmergencySchemaCapabilities();
  const req = priorityPool.request();
  req.input('Id', sql.UniqueIdentifier, emergencyId);

  if (caps.hasColumns) {
    const res = await req.query<{
      id: string;
      hospitalId: string;
      tenBenhVien: string;
      maBenhAn: string;
      nhomMauCan: BloodType;
      rhFactor: RhFactor;
      soLuongTui: number;
      mucDoKhan: string;
      trangThaiXuLy: string;
      thoiGianXacNhan: Date | null;
      phanHoiKhoMau: 'CON_MAU' | 'HET_MAU' | null;
      thoiGianBaoLanhDao: Date | null;
      createdAt: Date;
    }>(`
      SELECT
        e.id,
        e.hospitalId,
        h.tenBenhVien,
        e.maBenhAn,
        e.nhomMauCan,
        e.rhFactor,
        e.soLuongTui,
        e.mucDoKhan,
        e.trangThaiXuLy,
        e.thoiGianXacNhan,
        e.phanHoiKhoMau,
        e.thoiGianBaoLanhDao,
        e.createdAt
      FROM dbo.EmergencyRequests e
      INNER JOIN dbo.Hospitals h ON h.id = e.hospitalId
      WHERE e.id = @Id;
    `);
    return res.recordset[0] ?? null;
  }

  const res = await req.query<{
    id: string;
    hospitalId: string;
    tenBenhVien: string;
    maBenhAn: string;
    nhomMauCan: BloodType;
    rhFactor: RhFactor;
    soLuongTui: number;
    mucDoKhan: string;
    trangThaiXuLy: string;
    thoiGianXacNhan: Date | null;
    createdAt: Date;
  }>(`
    SELECT
      e.id,
      e.hospitalId,
      h.tenBenhVien,
      e.maBenhAn,
      e.nhomMauCan,
      e.rhFactor,
      e.soLuongTui,
      e.mucDoKhan,
      e.trangThaiXuLy,
      e.thoiGianXacNhan,
      e.createdAt
    FROM dbo.EmergencyRequests e
    INNER JOIN dbo.Hospitals h ON h.id = e.hospitalId
    WHERE e.id = @Id;
  `);
  const row = res.recordset[0];
  if (!row) return null;
  const fallbackResp = getFallbackResponse(row.id);
  return {
    ...row,
    phanHoiKhoMau: fallbackResp?.phanHoiKhoMau ?? null,
    thoiGianBaoLanhDao: getFallbackEscalatedAt(row.id),
  };
}

export async function callAcknowledgeEmergencyRequest(options: {
  emergencyId: string;
  staffUserId: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('EmergencyRequestId', sql.UniqueIdentifier, options.emergencyId);
  req.input('StaffUserId', sql.UniqueIdentifier, options.staffUserId);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    id: string;
    trangThaiXuLy: string;
    thoiGianXacNhan: Date | null;
    nguoiXacNhanId: string | null;
  }>('dbo.usp_AcknowledgeEmergencyRequest');
  return res.recordset[0]!;
}

export async function callRespondEmergencyRequest(options: {
  emergencyId: string;
  staffUserId: string;
  stockStatus: 'CON_MAU' | 'HET_MAU';
  note?: string;
  ip: string | null;
}) {
  const caps = await getEmergencySchemaCapabilities();
  if (caps.hasColumns && caps.hasRespondProc) {
    const req = priorityPool.request();
    req.input('EmergencyRequestId', sql.UniqueIdentifier, options.emergencyId);
    req.input('StaffUserId', sql.UniqueIdentifier, options.staffUserId);
    req.input('PhanHoiKhoMau', sql.VarChar(20), options.stockStatus);
    req.input('GhiChuPhanHoi', sql.NVarChar(500), options.note ?? null);
    req.input('DiaChiIP', sql.VarChar(45), options.ip);

    const res = await req.execute<{
      id: string;
      hospitalId: string;
      tenBenhVien: string;
      maBenhAn: string;
      nhomMauCan: BloodType;
      rhFactor: RhFactor;
      soLuongTui: number;
      mucDoKhan: string;
      trangThaiXuLy: string;
      thoiGianXacNhan: Date | null;
      nguoiXacNhanId: string | null;
      phanHoiKhoMau: 'CON_MAU' | 'HET_MAU';
      ghiChuPhanHoi: string | null;
      thoiGianPhanHoi: Date | null;
      nguoiPhanHoiEmail: string | null;
      thoiGianBaoLanhDao: Date | null;
      createdAt: Date;
    }>('dbo.usp_RespondEmergencyRequest');
    return res.recordset[0]!;
  }

  // Fallback khi CSDL production chua co quyen chay DDL them cot/SP moi
  const existing = await findEmergencyAckStatus(options.emergencyId);
  if (!existing) {
    throw new AppError({
      message: 'Không tìm thấy lệnh cấp cứu.',
      statusCode: 404,
      code: 'EMERGENCY_REQUEST_NOT_FOUND',
    });
  }
  if (existing.trangThaiXuLy === 'COMPLETED' || existing.trangThaiXuLy === 'CANCELLED') {
    throw new AppError({
      message: 'Lệnh SOS đã đóng, không thể gửi phản hồi thêm.',
      statusCode: 409,
      code: 'EMERGENCY_REQUEST_CLOSED',
    });
  }

  const ack = await callAcknowledgeEmergencyRequest({
    emergencyId: options.emergencyId,
    staffUserId: options.staffUserId,
    ip: options.ip,
  });

  const userReq = mainPool.request();
  userReq.input('StaffUserId', sql.UniqueIdentifier, options.staffUserId);
  const userRes = await userReq.query<{ email: string }>(
    'SELECT email FROM dbo.Users WHERE id = @StaffUserId;',
  );
  const responderEmail = userRes.recordset[0]?.email ?? null;
  const now = new Date();
  const cleanNote = options.note?.trim() || null;

  memoryStore.set<FallbackEmergencyResponse>(`sos:response:${existing.id.toLowerCase()}`, {
    value: {
      phanHoiKhoMau: options.stockStatus,
      ghiChuPhanHoi: cleanNote,
      thoiGianPhanHoi: now,
      nguoiPhanHoiEmail: responderEmail,
    },
    ttlSeconds: FALLBACK_SOS_TTL_SECONDS,
  });

  return {
    id: existing.id,
    hospitalId: existing.hospitalId,
    tenBenhVien: existing.tenBenhVien,
    maBenhAn: existing.maBenhAn,
    nhomMauCan: existing.nhomMauCan,
    rhFactor: existing.rhFactor,
    soLuongTui: existing.soLuongTui,
    mucDoKhan: existing.mucDoKhan,
    trangThaiXuLy: ack.trangThaiXuLy,
    thoiGianXacNhan: ack.thoiGianXacNhan,
    nguoiXacNhanId: ack.nguoiXacNhanId,
    phanHoiKhoMau: options.stockStatus,
    ghiChuPhanHoi: cleanNote,
    thoiGianPhanHoi: now,
    nguoiPhanHoiEmail: responderEmail,
    thoiGianBaoLanhDao: existing.thoiGianBaoLanhDao,
    createdAt: existing.createdAt,
  };
}

export async function callMarkEmergencyLeaderEscalated(options: {
  emergencyId: string;
  recipientEmails: string[];
}): Promise<{ marked: boolean; thoiGianBaoLanhDao: Date | null }> {
  const caps = await getEmergencySchemaCapabilities();
  if (caps.hasColumns && caps.hasEscalateProc) {
    const req = priorityPool.request();
    req.input('EmergencyRequestId', sql.UniqueIdentifier, options.emergencyId);
    req.input('RecipientEmails', sql.NVarChar(500), options.recipientEmails.join(', '));
    const res = await req.execute<{ marked: boolean; thoiGianBaoLanhDao: Date | null }>(
      'dbo.usp_MarkEmergencyLeaderEscalated',
    );
    const row = res.recordset[0];
    return {
      marked: Boolean(row?.marked),
      thoiGianBaoLanhDao: row?.thoiGianBaoLanhDao ?? null,
    };
  }

  const key = `sos:escalated:${options.emergencyId.toLowerCase()}`;
  const existing = memoryStore.get<Date>(key);
  if (existing) {
    return { marked: false, thoiGianBaoLanhDao: existing };
  }
  const now = new Date();
  memoryStore.set<Date>(key, { value: now, ttlSeconds: FALLBACK_SOS_TTL_SECONDS });
  return { marked: true, thoiGianBaoLanhDao: now };
}

export async function callDispatchBloodBagsFefo(options: {
  input: DispatchBloodBagsInput;
  dispatchedBy: string;
  ip: string | null;
}) {
  const items: DispatchBloodItemInput[] =
    options.input.items && options.input.items.length > 0
      ? options.input.items
      : [
          {
            bloodType: options.input.bloodType!,
            rhFactor: options.input.rhFactor!,
            unitsNeeded: options.input.unitsNeeded!,
          },
        ];

  const req = priorityPool.request();
  req.input('HospitalId', sql.UniqueIdentifier, options.input.hospitalId);
  req.input('ItemsJson', sql.NVarChar(sql.MAX), JSON.stringify(items));
  req.input('BienSoXe', sql.NVarChar(20), options.input.bienSoXe);
  req.input('TaiXeHotline', sql.VarChar(15), options.input.taiXeHotline);
  req.input('EmergencyRequestId', sql.UniqueIdentifier, options.input.emergencyRequestId ?? null);
  req.input('DispatchedBy', sql.UniqueIdentifier, options.dispatchedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute('dbo.usp_DispatchMultipleBloodBagsFEFO');
  const recordsets = res.recordsets as unknown as [
    Array<{ dispatchId: string; hospitalId: string; bienSoXe: string; taiXeHotline: string }>,
    Array<{
      bagId: string;
      maVachTuiMau: string;
      nhomMau: BloodType;
      rhFactor: RhFactor;
      theTich: number;
      ngayHetHan: Date;
    }>,
  ];
  return { dispatch: recordsets[0][0]!, bags: recordsets[1] ?? [] };
}

export async function callUpdateBloodDispatch(options: {
  dispatchId: string;
  input: UpdateDispatchInput;
  updatedBy: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('DispatchId', sql.UniqueIdentifier, options.dispatchId);
  req.input('HospitalId', sql.UniqueIdentifier, options.input.hospitalId);
  req.input('BienSoXe', sql.NVarChar(20), options.input.bienSoXe);
  req.input('TaiXeHotline', sql.VarChar(15), options.input.taiXeHotline);
  req.input(
    'ItemsJson',
    sql.NVarChar(sql.MAX),
    options.input.items ? JSON.stringify(options.input.items) : null,
  );
  req.input('UpdatedBy', sql.UniqueIdentifier, options.updatedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute('dbo.usp_UpdateBloodDispatch');
  const recordsets = res.recordsets as unknown as [
    Array<{ dispatchId: string; hospitalId: string; bienSoXe: string; taiXeHotline: string }>,
    Array<{ nhomMau: BloodType; rhFactor: RhFactor }>,
  ];
  return {
    dispatch: recordsets[0][0]!,
    affectedGroups: recordsets[1] ?? [],
  };
}

export async function callDeleteBloodDispatch(options: {
  dispatchId: string;
  deletedBy: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('DispatchId', sql.UniqueIdentifier, options.dispatchId);
  req.input('DeletedBy', sql.UniqueIdentifier, options.deletedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute('dbo.usp_DeleteBloodDispatch');
  const recordsets = res.recordsets as unknown as [
    Array<{ dispatchId: string; hospitalId: string }>,
    Array<{ bagId: string; maVachTuiMau: string; nhomMau: BloodType; rhFactor: RhFactor }>,
  ];
  return {
    dispatch: recordsets[0][0]!,
    releasedBags: recordsets[1] ?? [],
  };
}

export async function callDispatchSingleBloodBag(options: {
  input: DispatchSingleBloodBagInput;
  dispatchedBy: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  const vehicle = options.input.bienSoXe?.trim() || (options.input.hospitalId ? '' : 'Xuất trực tiếp');
  const hotline = options.input.taiXeHotline?.trim() || (options.input.hospitalId ? '' : '');

  req.input('BagId', sql.UniqueIdentifier, options.input.bagId);
  req.input('DestinationHospitalId', sql.UniqueIdentifier, options.input.hospitalId ?? null);
  req.input('DestinationName', sql.NVarChar(250), options.input.destinationName ?? null);
  req.input('BienSoXe', sql.NVarChar(20), vehicle);
  req.input('TaiXeHotline', sql.VarChar(15), hotline);
  req.input('DispatchedBy', sql.UniqueIdentifier, options.dispatchedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    dispatchId: string;
    hospitalId: string | null;
    tenBenhVienXuat: string;
    tenBenhVien: string;
    bienSoXe: string;
    taiXeHotline: string;
    bagId: string;
    maVachTuiMau: string;
    nhomMau: BloodType;
    rhFactor: RhFactor;
  }>('dbo.usp_DispatchSingleBloodBagFEFO');
  return res.recordset[0]!;
}

export async function callHospitalReceiveBloodBag(options: {
  input: VerifyAndReceiveInput;
  receiverUserId: string;
  ip: string | null;
}) {
  const req = priorityPool.request();
  req.input('BagCode', sql.VarChar(60), options.input.bagCode);
  req.input('ReceiverUserId', sql.UniqueIdentifier, options.receiverUserId);
  req.input('NhietDo', sql.Decimal(4, 1), options.input.temperatureRecorded);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    bagId: string;
    maVachTuiMau: string;
    nhomMau: BloodType;
    rhFactor: RhFactor;
    theTich: number;
    trangThai: string;
    tenBenhVien: string;
    thoiGianTiepNhan: Date;
    donorName: string;
    laNhomMauHiem: boolean;
    donorPhone: string | null;
    donorEmail: string | null;
  }>('dbo.usp_HospitalReceiveBloodBag');
  return res.recordset[0]!;
}

export async function queryEmergencyRequests(hospitalId: string | null) {
  const caps = await getEmergencySchemaCapabilities();
  const req = mainPool.request();
  req.input('HospitalId', sql.UniqueIdentifier, hospitalId);

  if (caps.hasColumns) {
    const res = await req.query(`
      SELECT
        e.id,
        e.hospitalId,
        h.tenBenhVien,
        e.maBenhAn,
        e.nhomMauCan,
        e.rhFactor,
        e.soLuongTui,
        e.mucDoKhan,
        e.trangThaiXuLy,
        e.thoiGianXacNhan,
        e.phanHoiKhoMau,
        e.ghiChuPhanHoi,
        e.thoiGianPhanHoi,
        respUser.email AS nguoiPhanHoiEmail,
        e.thoiGianBaoLanhDao,
        e.createdAt
      FROM dbo.EmergencyRequests e
      INNER JOIN dbo.Hospitals h ON h.id = e.hospitalId
      LEFT JOIN dbo.Users respUser ON respUser.id = e.nguoiPhanHoiId
      WHERE (
        @HospitalId IS NULL
        OR e.hospitalId = @HospitalId
        OR (
          @HospitalId IN (
            '11111111-1111-1111-1111-111111111101',
            '11111111-1111-1111-1111-111111111102'
          )
          AND e.hospitalId IN (
            '11111111-1111-1111-1111-111111111101',
            '11111111-1111-1111-1111-111111111102'
          )
        )
      )
      ORDER BY e.createdAt DESC;
    `);
    return res.recordset;
  }

  const res = await req.query<{
    id: string;
    hospitalId: string;
    tenBenhVien: string;
    maBenhAn: string;
    nhomMauCan: BloodType;
    rhFactor: RhFactor;
    soLuongTui: number;
    mucDoKhan: string;
    trangThaiXuLy: string;
    thoiGianXacNhan: Date | null;
    createdAt: Date;
  }>(`
    SELECT
      e.id,
      e.hospitalId,
      h.tenBenhVien,
      e.maBenhAn,
      e.nhomMauCan,
      e.rhFactor,
      e.soLuongTui,
      e.mucDoKhan,
      e.trangThaiXuLy,
      e.thoiGianXacNhan,
      e.createdAt
    FROM dbo.EmergencyRequests e
    INNER JOIN dbo.Hospitals h ON h.id = e.hospitalId
    WHERE (
      @HospitalId IS NULL
      OR e.hospitalId = @HospitalId
      OR (
        @HospitalId IN (
          '11111111-1111-1111-1111-111111111101',
          '11111111-1111-1111-1111-111111111102'
        )
        AND e.hospitalId IN (
          '11111111-1111-1111-1111-111111111101',
          '11111111-1111-1111-1111-111111111102'
        )
      )
    )
    ORDER BY e.createdAt DESC;
  `);

  return res.recordset.map((row) => {
    const fallbackResp = getFallbackResponse(row.id);
    return {
      ...row,
      phanHoiKhoMau:
        fallbackResp?.phanHoiKhoMau ??
        (row.trangThaiXuLy === 'DISPATCHED' || row.trangThaiXuLy === 'COMPLETED'
          ? 'CON_MAU'
          : null),
      ghiChuPhanHoi: fallbackResp?.ghiChuPhanHoi ?? null,
      thoiGianPhanHoi: fallbackResp?.thoiGianPhanHoi ?? null,
      nguoiPhanHoiEmail: fallbackResp?.nguoiPhanHoiEmail ?? null,
      thoiGianBaoLanhDao: getFallbackEscalatedAt(row.id),
    };
  });
}

export async function queryDispatches(options: {
  hospitalId: string | null;
  query: ListDispatchesQuery;
}) {
  const countReq = mainPool.request();
  bindDispatchInputs(countReq, options);
  const countRes = await countReq.query<{ total: number }>(
    `SELECT COUNT(*) AS total FROM dbo.HospitalDispatches d ${DISPATCH_WHERE};`,
  );
  const limitClause = buildOffsetClause(options.query.page, options.query.limit);
  const dataReq = mainPool.request();
  bindDispatchInputs(dataReq, options);
  const rowsRes = await dataReq.query(`
    SELECT d.id, d.hospitalId, COALESCE(d.noiNhanTuiMau, h.tenBenhVien) AS tenBenhVien,
      COALESCE(sourceHospital.tenBenhVien, N'Kho Trung tâm Hội Chữ Thập Đỏ') AS tenBenhVienXuat,
      d.emergencyRequestId, d.bienSoXe,
      d.taiXeHotline, d.thoiGianXuatKho, d.trangThaiGiao, COUNT(b.id) AS soTuiMau,
      STRING_AGG(CONCAT(bb.nhomMau, bb.rhFactor), ', ') AS nhomMauList,
      STRING_AGG(CAST(bb.maVachTuiMau AS NVARCHAR(MAX)), N',') AS maVachTuiMauList,
      MAX(b.thoiGianTiepNhan) AS thoiGianTiepNhan,
      MAX(u.email) AS nguoiTiepNhan,
      AVG(b.nhietDoGhiNhan) AS nhietDoGhiNhan,
      COUNT(b.thoiGianTiepNhan) AS soTuiDaNhan
    FROM dbo.HospitalDispatches d
    LEFT JOIN dbo.Hospitals h ON h.id = d.hospitalId
    LEFT JOIN dbo.Users dispatchingUser ON dispatchingUser.id = d.dispatchedBy
    LEFT JOIN dbo.Hospitals sourceHospital ON sourceHospital.id = dispatchingUser.hospitalId
    LEFT JOIN dbo.HospitalDispatchBags b ON b.dispatchId = d.id
    LEFT JOIN dbo.BloodBags bb ON bb.id = b.bagId
    LEFT JOIN dbo.Users u ON u.id = b.nhanVienNhanId
    ${DISPATCH_WHERE}
    GROUP BY d.id, d.hospitalId, d.noiNhanTuiMau, h.tenBenhVien, d.emergencyRequestId,
      sourceHospital.tenBenhVien, d.bienSoXe, d.taiXeHotline,
      d.thoiGianXuatKho, d.trangThaiGiao
    ORDER BY d.thoiGianXuatKho DESC ${limitClause};
  `);
  return { rows: rowsRes.recordset, total: countRes.recordset[0]?.total ?? 0 };
}

export interface HospitalRow {
  id: string;
  tenBenhVien: string;
  diaChi: string;
  hotlineCapCuu: string;
  toaDoLat: number | null;
  toaDoLng: number | null;
  trangThaiHopTac: string;
}

export async function queryHospitals(): Promise<HospitalRow[]> {
  const res = await mainPool.request().query<HospitalRow>(`
    SELECT id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac
    FROM dbo.Hospitals
    ORDER BY tenBenhVien ASC;
  `);
  return res.recordset;
}

export interface BloodBagLookupRow {
  id: string;
  bagExists?: boolean;
  bloodGroupKnown?: boolean;
  maVachTuiMau: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  theTich: number;
  ngayLayMau: string;
  ngayHetHan: string;
  trangThai: string;
  ketQuaSangLoc?: string | null;
  viTriKhoLanh: string | null;
  destinationHospitalId: string | null;
  destinationHospitalName: string | null;
  daysRemaining: number;
  dispatchId: string | null;
  bienSoXe: string | null;
  taiXeHotline: string | null;
  thoiGianXuatKho: string | null;
  thoiGianTiepNhan: string | null;
  nhietDoGhiNhan: number | null;
  receiverEmail: string | null;
  receivedHospitalName: string | null;
  stt?: number | null;
  buocHienTai?: string | null;
  donorName?: string | null;
  donorCccd?: string | null;
  donorBirthDate?: string | null;
  donorGender?: string | null;
  laNhomMauHiem?: boolean | null;
  eventCode?: string | null;
  eventName?: string | null;
  eventLocation?: string | null;
  eventDate?: string | null;
  doctorName?: string | null;
  huyetApTamThu?: number | null;
  huyetApTamTruong?: number | null;
  nhipTim?: number | null;
  canNang?: number | null;
  hemoglobin?: number | null;
  hbsagTest?: string | null;
  hcvTest?: string | null;
  hivTest?: string | null;
}

export async function lookupBloodBagByCode(code: string): Promise<BloodBagLookupRow | null> {
  const req = mainPool.request();
  req.input('Code', sql.VarChar(60), code);
  const res = await req.query<BloodBagLookupRow>(`
    SELECT TOP 1
      b.id,
      CAST(1 AS BIT) AS bagExists,
      CAST(1 AS BIT) AS bloodGroupKnown,
      b.maVachTuiMau,
      b.nhomMau,
      b.rhFactor,
      b.theTich,
      CASE WHEN b.ngayLayMau IS NOT NULL THEN CONVERT(VARCHAR(30), b.ngayLayMau, 127) + 'Z' END AS ngayLayMau,
      CASE WHEN b.ngayHetHan IS NOT NULL THEN CONVERT(VARCHAR(30), b.ngayHetHan, 127) + 'Z' END AS ngayHetHan,
      b.trangThai,
      b.ketQuaSangLoc,
      b.viTriKhoLanh,
      b.destinationHospitalId,
      COALESCE(d.noiNhanTuiMau, dh.tenBenhVien) AS destinationHospitalName,
      DATEDIFF(DAY, SYSUTCDATETIME(), b.ngayHetHan) AS daysRemaining,
      d.id AS dispatchId,
      d.bienSoXe,
      d.taiXeHotline,
      CASE WHEN d.thoiGianXuatKho IS NOT NULL THEN CONVERT(VARCHAR(30), d.thoiGianXuatKho, 127) + 'Z' END AS thoiGianXuatKho,
      CASE WHEN hdb.thoiGianTiepNhan IS NOT NULL THEN CONVERT(VARCHAR(30), hdb.thoiGianTiepNhan, 127) + 'Z' END AS thoiGianTiepNhan,
      hdb.nhietDoGhiNhan,
      u.email AS receiverEmail,
      rh.tenBenhVien AS receivedHospitalName,
      c.stt,
      c.buocHienTai,
      dn.hoTen AS donorName,
      dn.cccd AS donorCccd,
      CONVERT(VARCHAR(10), dn.ngaySinh, 23) AS donorBirthDate,
      dn.gioiTinh AS donorGender,
      dn.laNhomMauHiem,
      ev.maSuKien AS eventCode,
      ev.tenSuKien AS eventName,
      ev.diaDiem AS eventLocation,
      CONVERT(VARCHAR(10), ev.ngayToChuc, 23) AS eventDate,
      ce.tenBacSiKham AS doctorName,
      ce.huyetApTamThu,
      ce.huyetApTamTruong,
      ce.nhipTim,
      ce.canNang,
      st.hemoglobin,
      st.hbsagTest,
      st.hcvTest,
      st.hivTest
    FROM dbo.BloodBags b
    LEFT JOIN dbo.DonorCheckIns c ON c.id = b.checkInId
    LEFT JOIN dbo.Donors dn ON dn.id = c.donorId
    LEFT JOIN dbo.DonationEvents ev ON ev.id = c.eventId
    LEFT JOIN dbo.ClinicalExams ce ON ce.checkInId = c.id
    LEFT JOIN dbo.ScreeningTests st ON st.checkInId = c.id
    LEFT JOIN dbo.Hospitals dh ON dh.id = b.destinationHospitalId
    LEFT JOIN dbo.HospitalDispatchBags hdb ON hdb.bagId = b.id
    LEFT JOIN dbo.HospitalDispatches d ON d.id = hdb.dispatchId
    LEFT JOIN dbo.Users u ON u.id = hdb.nhanVienNhanId
    LEFT JOIN dbo.Hospitals rh ON rh.id = u.hospitalId
    WHERE b.maVachTuiMau = @Code OR b.qrCode = @Code
    ORDER BY d.thoiGianXuatKho DESC;
  `);
  return res.recordset[0] ?? null;
}

export async function lookupCheckInStickerByCode(code: string): Promise<BloodBagLookupRow | null> {
  const req = mainPool.request();
  req.input('Code', sql.VarChar(80), code);
  const res = await req.query<BloodBagLookupRow>(`
    SELECT TOP 1
      c.id,
      CAST(0 AS BIT) AS bagExists,
      CASE WHEN COALESCE(st.nhomMauSoBo, dn.nhomMau) IS NOT NULL AND COALESCE(st.rhFactorSoBo, dn.rhFactor) IS NOT NULL THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS bloodGroupKnown,
      CONCAT(
        'BAG-', YEAR(ev.ngayToChuc), '-', RIGHT(CONCAT('0000000000', c.stt), 10),
        '-', REPLACE(CONVERT(CHAR(36), c.eventId), '-', '')
      ) AS maVachTuiMau,
      COALESCE(st.nhomMauSoBo, dn.nhomMau, 'O') AS nhomMau,
      COALESCE(st.rhFactorSoBo, dn.rhFactor, '+') AS rhFactor,
      COALESCE(ce.theTichDuocPhep, c.luongMauDangKy) AS theTich,
      '' AS ngayLayMau,
      '' AS ngayHetHan,
      'PENDING_COLLECTION' AS trangThai,
      NULL AS ketQuaSangLoc,
      NULL AS viTriKhoLanh,
      NULL AS destinationHospitalId,
      NULL AS destinationHospitalName,
      0 AS daysRemaining,
      NULL AS dispatchId,
      NULL AS bienSoXe,
      NULL AS taiXeHotline,
      NULL AS thoiGianXuatKho,
      NULL AS thoiGianTiepNhan,
      NULL AS nhietDoGhiNhan,
      NULL AS receiverEmail,
      NULL AS receivedHospitalName,
      c.stt,
      c.buocHienTai,
      dn.hoTen AS donorName,
      dn.cccd AS donorCccd,
      CONVERT(VARCHAR(10), dn.ngaySinh, 23) AS donorBirthDate,
      dn.gioiTinh AS donorGender,
      dn.laNhomMauHiem,
      ev.maSuKien AS eventCode,
      ev.tenSuKien AS eventName,
      ev.diaDiem AS eventLocation,
      CONVERT(VARCHAR(10), ev.ngayToChuc, 23) AS eventDate,
      ce.tenBacSiKham AS doctorName,
      ce.huyetApTamThu,
      ce.huyetApTamTruong,
      ce.nhipTim,
      ce.canNang,
      st.hemoglobin,
      st.hbsagTest,
      st.hcvTest,
      st.hivTest
    FROM dbo.DonorCheckIns c
    INNER JOIN dbo.Donors dn ON dn.id = c.donorId
    INNER JOIN dbo.DonationEvents ev ON ev.id = c.eventId
    LEFT JOIN dbo.ClinicalExams ce ON ce.checkInId = c.id
    LEFT JOIN dbo.ScreeningTests st ON st.checkInId = c.id
    WHERE CONCAT(
      'BAG-', YEAR(ev.ngayToChuc), '-', RIGHT(CONCAT('0000000000', c.stt), 10),
      '-', REPLACE(CONVERT(CHAR(36), c.eventId), '-', '')
    ) = @Code;
  `);
  return res.recordset[0] ?? null;
}

export async function queryActiveBags(hospitalId: string | null): Promise<BloodBagLookupRow[]> {
  const req = mainPool.request();
  req.input('HospitalId', sql.UniqueIdentifier, hospitalId);
  const res = await req.query<BloodBagLookupRow>(`
    SELECT
      b.id,
      b.maVachTuiMau,
      b.nhomMau,
      b.rhFactor,
      b.theTich,
      CASE WHEN b.ngayLayMau IS NOT NULL THEN CONVERT(VARCHAR(30), b.ngayLayMau, 127) + 'Z' END AS ngayLayMau,
      CASE WHEN b.ngayHetHan IS NOT NULL THEN CONVERT(VARCHAR(30), b.ngayHetHan, 127) + 'Z' END AS ngayHetHan,
      b.trangThai,
      b.ketQuaSangLoc,
      b.viTriKhoLanh,
      b.destinationHospitalId,
      COALESCE(d.noiNhanTuiMau, dh.tenBenhVien) AS destinationHospitalName,
      DATEDIFF(DAY, SYSUTCDATETIME(), b.ngayHetHan) AS daysRemaining,
      d.id AS dispatchId,
      d.bienSoXe,
      d.taiXeHotline,
      CASE WHEN d.thoiGianXuatKho IS NOT NULL THEN CONVERT(VARCHAR(30), d.thoiGianXuatKho, 127) + 'Z' END AS thoiGianXuatKho,
      CASE WHEN hdb.thoiGianTiepNhan IS NOT NULL THEN CONVERT(VARCHAR(30), hdb.thoiGianTiepNhan, 127) + 'Z' END AS thoiGianTiepNhan,
      hdb.nhietDoGhiNhan,
      u.email AS receiverEmail,
      rh.tenBenhVien AS receivedHospitalName
    FROM dbo.BloodBags b
    LEFT JOIN dbo.Hospitals dh ON dh.id = b.destinationHospitalId
    LEFT JOIN dbo.HospitalDispatchBags hdb ON hdb.bagId = b.id
    LEFT JOIN dbo.HospitalDispatches d ON d.id = hdb.dispatchId
    LEFT JOIN dbo.Users u ON u.id = hdb.nhanVienNhanId
    LEFT JOIN dbo.Hospitals rh ON rh.id = u.hospitalId
    WHERE (
      (@HospitalId IS NULL AND b.trangThai = 'IN_STOCK')
      OR (
        b.trangThai IN ('IN_TRANSIT', 'HOSPITAL_RECEIVED')
        AND (@HospitalId IS NULL OR b.destinationHospitalId = @HospitalId)
      )
    )
    ORDER BY
      CASE b.trangThai
        WHEN 'IN_TRANSIT' THEN 1
        WHEN 'IN_STOCK' THEN 2
        WHEN 'HOSPITAL_RECEIVED' THEN 3
        ELSE 4
      END,
      b.updatedAt DESC;
  `);
  return res.recordset;
}
