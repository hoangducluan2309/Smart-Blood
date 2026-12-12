import sql from 'mssql';

import { mainPool } from '../../config/database.js';
import { buildOffsetClause } from '../../shared/pagination.js';
import type { BloodType, CheckInStep, RhFactor } from '../../types/domain.js';
import type { CollectBloodBagInput, EditMedicalRecordInput, QueueListQuery, RapidTestInput } from './schemas.js';

export interface MedicalQueueRow {
  checkInId: string;
  eventId: string;
  stt: number;
  donorId: string;
  hoTen: string;
  cccd: string;
  ngaySinh: string | null;
  gioiTinh: string | null;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean;
  luongMauDangKy: number;
  buocHienTai: CheckInStep;
  lyDoTamHoan: string | null;
  thoiGianCheckIn: Date;
  bloodBagId?: string | null;
  bloodBagStatus?: string | null;
  maVachTuiMau?: string | null;
  barcode: string;
  theTichThucTe?: number | null;
  viTriKhoLanh?: string | null;
  huyetApTamThu?: number | null;
  huyetApTamTruong?: number | null;
  nhipTim?: number | null;
  canNang?: number | null;
  theTichDuocPhep?: number | null;
  ketLuanKham?: string | null;
  lyDoTuChoi?: string | null;
  tenBacSiKham?: string | null;
  hemoglobin?: number | null;
  hbsagTest?: string | null;
  hcvTest?: string | null;
  hivTest?: string | null;
  nhomMauSoBo?: string | null;
  rhFactorSoBo?: string | null;
  soLanHienTruoc?: number;
  isNewDonor?: boolean;
}

const QUEUE_WHERE = `
  WHERE c.eventId = @EventId
    AND (@Buoc IS NULL OR c.buocHienTai = @Buoc)
    AND (@Search IS NULL OR d.hoTen LIKE @Search OR CAST(c.stt AS VARCHAR(10)) = @ExactStt)
`;

function bindQueueInputs(
  req: sql.Request,
  options: { eventId: string; query: QueueListQuery },
): void {
  const { eventId, query } = options;
  req.input('EventId', sql.UniqueIdentifier, eventId);
  req.input('Buoc', sql.VarChar(20), query.buocHienTai ?? null);
  req.input('Search', sql.NVarChar(100), query.search ? `%${query.search}%` : null);
  req.input('ExactStt', sql.VarChar(10), query.search ?? '');
}

export async function queryMedicalQueue(options: {
  eventId: string;
  query: QueueListQuery;
}): Promise<{ rows: MedicalQueueRow[]; total: number }> {
  const countReq = mainPool.request();
  bindQueueInputs(countReq, options);
  const countRes = await countReq.query<{ total: number }>(`
    SELECT COUNT(*) AS total FROM dbo.DonorCheckIns c
    INNER JOIN dbo.Donors d ON d.id = c.donorId ${QUEUE_WHERE};
  `);

  const limitClause = buildOffsetClause(options.query.page, options.query.limit);
  const dir = options.query.sortOrder === 'desc' ? 'DESC' : 'ASC';
  const dataReq = mainPool.request();
  bindQueueInputs(dataReq, options);
  const rowsRes = await dataReq.query<MedicalQueueRow>(`
    SELECT
      c.id AS checkInId,
      c.eventId,
      c.stt,
      d.id AS donorId,
      d.hoTen,
      d.cccd,
      CONVERT(VARCHAR(10), d.ngaySinh, 23) AS ngaySinh,
      d.gioiTinh,
      CASE
        WHEN (
          SELECT COUNT(*)
          FROM dbo.DonorCheckIns c_past
          WHERE c_past.donorId = d.id
            AND c_past.id <> c.id
            AND c_past.buocHienTai = 'HOAN_THANH'
        ) > 0 THEN d.nhomMau
        WHEN st.id IS NOT NULL THEN COALESCE(st.nhomMauSoBo, d.nhomMau)
        WHEN d.nhomMau IS NOT NULL AND (
          SELECT COUNT(*)
          FROM dbo.DonorCheckIns c_all
          WHERE c_all.donorId = d.id
            AND c_all.id <> c.id
        ) > 0 THEN d.nhomMau
        ELSE NULL
      END AS nhomMau,
      CASE
        WHEN (
          SELECT COUNT(*)
          FROM dbo.DonorCheckIns c_past
          WHERE c_past.donorId = d.id
            AND c_past.id <> c.id
            AND c_past.buocHienTai = 'HOAN_THANH'
        ) > 0 THEN d.rhFactor
        WHEN st.id IS NOT NULL THEN COALESCE(st.rhFactorSoBo, d.rhFactor)
        WHEN d.rhFactor IS NOT NULL AND (
          SELECT COUNT(*)
          FROM dbo.DonorCheckIns c_all
          WHERE c_all.donorId = d.id
            AND c_all.id <> c.id
        ) > 0 THEN d.rhFactor
        ELSE NULL
      END AS rhFactor,
      d.laNhomMauHiem,
      c.luongMauDangKy,
      c.buocHienTai,
      c.lyDoTamHoan,
      c.thoiGianCheckIn,
      b.id AS bloodBagId,
      b.trangThai AS bloodBagStatus,
      b.maVachTuiMau,
      COALESCE(
        b.maVachTuiMau,
        CONCAT(
          'BAG-', YEAR(e.ngayToChuc), '-', RIGHT(CONCAT('0000000000', c.stt), 10),
          '-', REPLACE(CONVERT(CHAR(36), c.eventId), '-', '')
        )
      ) AS barcode,
      b.theTich AS theTichThucTe,
      b.viTriKhoLanh,
      ce.huyetApTamThu,
      ce.huyetApTamTruong,
      ce.nhipTim,
      ce.canNang,
      ce.theTichDuocPhep,
      ce.ketLuan AS ketLuanKham,
      ce.lyDoTuChoi,
      ce.tenBacSiKham,
      st.hemoglobin,
      st.hbsagTest,
      st.hcvTest,
      st.hivTest,
      st.nhomMauSoBo,
      st.rhFactorSoBo,
      (
        SELECT COUNT(*)
        FROM dbo.DonorCheckIns c_past
        WHERE c_past.donorId = d.id
          AND c_past.id <> c.id
          AND c_past.buocHienTai = 'HOAN_THANH'
      ) AS soLanHienTruoc,
      CAST(
        CASE
          WHEN (
            SELECT COUNT(*)
            FROM dbo.DonorCheckIns c_past
            WHERE c_past.donorId = d.id
              AND c_past.id <> c.id
              AND c_past.buocHienTai = 'HOAN_THANH'
          ) > 0 THEN 0
          WHEN d.nhomMau IS NOT NULL AND st.id IS NULL AND (
            SELECT COUNT(*)
            FROM dbo.DonorCheckIns c_all
            WHERE c_all.donorId = d.id
              AND c_all.id <> c.id
          ) > 0 THEN 0
          ELSE 1
        END AS BIT
      ) AS isNewDonor
    FROM dbo.DonorCheckIns c
    INNER JOIN dbo.DonationEvents e ON e.id = c.eventId
    INNER JOIN dbo.Donors d ON d.id = c.donorId
    LEFT JOIN dbo.BloodBags b ON b.checkInId = c.id
    LEFT JOIN dbo.ClinicalExams ce ON ce.checkInId = c.id
    LEFT JOIN dbo.ScreeningTests st ON st.checkInId = c.id
    ${QUEUE_WHERE}
    ORDER BY c.stt ${dir} ${limitClause};
  `);
  return { rows: rowsRes.recordset, total: countRes.recordset[0]?.total ?? 0 };
}

interface ClinicalExamCallOptions {
  checkInId: string;
  bacSiId: string;
  huyetApTamThu: number;
  huyetApTamTruong: number;
  nhipTim: number;
  canNang: number;
  theTichDuocPhep: number | null;
  ketLuan: 'DAT' | 'TAM_HOAN';
  lyDoTuChoi: string | null;
  tenBacSiKham: string | null;
  ip: string | null;
}

interface MedicalCheckInState {
  buocHienTai: CheckInStep;
  luongMauDangKy: number;
  gioiTinh: string | null;
  theTichDuocPhep: number | null;
  hasClinicalExam: boolean;
  hasScreeningTest: boolean;
}

interface ScreeningTestResult {
  checkInId: string;
  eventId: string;
  stt: number;
  buocHienTai: CheckInStep;
  donorId: string;
  isRareBloodCandidate: boolean;
}

interface ScreeningTestCallOptions {
  input: RapidTestInput;
  kyThuatVienId: string;
  ketLuan: 'DAT' | 'TAM_HOAN';
  lyDoTamHoan: string | null;
  ip: string | null;
}

export async function getMedicalCheckInState(checkInId: string): Promise<MedicalCheckInState | null> {
  const result = await mainPool
    .request()
    .input('CheckInId', sql.UniqueIdentifier, checkInId)
    .query<{
      buocHienTai: CheckInStep;
      luongMauDangKy: number;
      gioiTinh: string | null;
      theTichDuocPhep: number | null;
      hasClinicalExam: boolean;
      hasScreeningTest: boolean;
    }>(`
      SELECT
        c.buocHienTai,
        c.luongMauDangKy,
        d.gioiTinh,
        ce.theTichDuocPhep,
        CAST(CASE WHEN ce.checkInId IS NULL THEN 0 ELSE 1 END AS BIT) AS hasClinicalExam,
        CAST(CASE WHEN st.checkInId IS NULL THEN 0 ELSE 1 END AS BIT) AS hasScreeningTest
      FROM dbo.DonorCheckIns c
      INNER JOIN dbo.Donors d ON d.id = c.donorId
      LEFT JOIN dbo.ClinicalExams ce ON ce.checkInId = c.id
      LEFT JOIN dbo.ScreeningTests st ON st.checkInId = c.id
      WHERE c.id = @CheckInId;
    `);
  return result.recordset[0] ?? null;
}

export async function callRecordClinicalExam(options: ClinicalExamCallOptions) {
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, options.checkInId);
  req.input('BacSiId', sql.UniqueIdentifier, options.bacSiId);
  req.input('HuyetApTamThu', sql.Int, options.huyetApTamThu);
  req.input('HuyetApTamTruong', sql.Int, options.huyetApTamTruong);
  req.input('NhipTim', sql.Int, options.nhipTim);
  req.input('CanNang', sql.Decimal(5, 2), options.canNang);
  req.input('TheTichDuocPhep', sql.Int, options.theTichDuocPhep);
  req.input('KetLuan', sql.VarChar(20), options.ketLuan);
  req.input('LyDoTuChoi', sql.NVarChar(500), options.lyDoTuChoi);
  req.input('TenBacSiKham', sql.NVarChar(150), options.tenBacSiKham);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<{
    checkInId: string;
    eventId: string;
    stt: number;
    buocHienTai: CheckInStep;
  }>('dbo.usp_RecordClinicalExam');
  return res.recordset[0]!;
}

export async function callRecordScreeningTest(
  options: ScreeningTestCallOptions,
): Promise<ScreeningTestResult> {
  const { input } = options;
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, input.checkInId);
  req.input('KyThuatVienId', sql.UniqueIdentifier, options.kyThuatVienId);
  req.input('Hemoglobin', sql.Decimal(4, 1), input.hemoglobin);
  req.input('HbsagTest', sql.VarChar(15), input.testHbsAg);
  req.input('HcvTest', sql.VarChar(15), input.testHCV);
  req.input('HivTest', sql.VarChar(15), input.testHIV);
  req.input('NhomMauSoBo', sql.VarChar(2), input.nhomMauXacNhan);
  req.input('RhFactorSoBo', sql.Char(1), input.rhFactor);
  req.input('KetLuan', sql.VarChar(20), options.ketLuan);
  req.input('LyDoTamHoan', sql.NVarChar(500), options.lyDoTamHoan);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<ScreeningTestResult>('dbo.usp_RecordScreeningTest');
  return res.recordset[0]!;
}

export async function updateExistingScreeningTest(
  options: ScreeningTestCallOptions,
): Promise<ScreeningTestResult> {
  const { input } = options;
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, input.checkInId);
  req.input('KyThuatVienId', sql.UniqueIdentifier, options.kyThuatVienId);
  req.input('Hemoglobin', sql.Decimal(4, 1), input.hemoglobin);
  req.input('HbsagTest', sql.VarChar(15), input.testHbsAg);
  req.input('HcvTest', sql.VarChar(15), input.testHCV);
  req.input('HivTest', sql.VarChar(15), input.testHIV);
  req.input('NhomMauSoBo', sql.VarChar(2), input.nhomMauXacNhan);
  req.input('RhFactorSoBo', sql.Char(1), input.rhFactor);
  req.input('KetLuan', sql.VarChar(20), options.ketLuan);
  req.input('LyDoTamHoan', sql.NVarChar(500), options.lyDoTamHoan);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const result = await req.query<ScreeningTestResult>(`
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
      BEGIN TRANSACTION;

      DECLARE @CurrentStep VARCHAR(20);
      DECLARE @DonorId UNIQUEIDENTIFIER;
      DECLARE @EventId UNIQUEIDENTIFIER;
      DECLARE @Stt INT;

      SELECT
        @CurrentStep = c.buocHienTai,
        @DonorId = c.donorId,
        @EventId = c.eventId,
        @Stt = c.stt
      FROM dbo.DonorCheckIns c WITH (UPDLOCK, ROWLOCK)
      WHERE c.id = @CheckInId;

      IF @CurrentStep IS NULL
        THROW 50030, N'Không tìm thấy lượt check-in.', 1;

      IF @CurrentStep <> 'CHO_XET_NGHIEM'
        THROW 50033, N'Lượt check-in không ở trạng thái chờ xét nghiệm nhanh.', 1;

      IF EXISTS (SELECT 1 FROM dbo.ScreeningTests WHERE checkInId = @CheckInId)
      BEGIN
        UPDATE dbo.ScreeningTests
        SET kyThuatVienId = @KyThuatVienId,
            hemoglobin = @Hemoglobin,
            hbsagTest = @HbsagTest,
            hcvTest = @HcvTest,
            hivTest = @HivTest,
            nhomMauSoBo = @NhomMauSoBo,
            rhFactorSoBo = @RhFactorSoBo,
            ketLuan = @KetLuan
        WHERE checkInId = @CheckInId;
      END
      ELSE
      BEGIN
        INSERT INTO dbo.ScreeningTests (
          id, checkInId, kyThuatVienId, hemoglobin, hbsagTest, hcvTest,
          hivTest, nhomMauSoBo, rhFactorSoBo, ketLuan
        )
        VALUES (
          NEWID(), @CheckInId, @KyThuatVienId, @Hemoglobin, @HbsagTest, @HcvTest,
          @HivTest, @NhomMauSoBo, @RhFactorSoBo, @KetLuan
        );
      END;

      UPDATE dbo.Donors
      SET nhomMau = @NhomMauSoBo,
          rhFactor = @RhFactorSoBo,
          updatedAt = SYSUTCDATETIME()
      WHERE id = @DonorId;

      DECLARE @NextStep VARCHAR(20) =
        CASE WHEN @KetLuan = 'DAT' THEN 'CHO_LAY_MAU' ELSE 'TAM_HOAN' END;

      UPDATE dbo.DonorCheckIns
      SET buocHienTai = @NextStep,
          lyDoTamHoan = CASE WHEN @KetLuan = 'TAM_HOAN' THEN @LyDoTamHoan ELSE NULL END,
          updatedAt = SYSUTCDATETIME()
      WHERE id = @CheckInId;

      DECLARE @LogDetail NVARCHAR(500) =
        CONCAT(N'checkInId=', @CheckInId, N'; ketLuan=', @KetLuan);
      EXEC dbo.usp_WriteAuditLog
        @KyThuatVienId, 'RAPID_SCREENING_TEST', @LogDetail, @DiaChiIP;

      COMMIT TRANSACTION;

      SELECT
        @CheckInId AS checkInId,
        @EventId AS eventId,
        @Stt AS stt,
        @NextStep AS buocHienTai,
        @DonorId AS donorId,
        CAST(CASE WHEN @RhFactorSoBo = '-' THEN 1 ELSE 0 END AS BIT) AS isRareBloodCandidate;
    END TRY
    BEGIN CATCH
      IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
      THROW;
    END CATCH;
  `);
  return result.recordset[0]!;
}

export async function callProcessBloodBagStockIn(options: {
  input: CollectBloodBagInput;
  collectedBy: string;
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, options.input.checkInId);
  req.input('TheTichThucTe', sql.Int, options.input.theTichThucTe);
  req.input('ViTriKhoLanhTamThoi', sql.NVarChar(100), options.input.viTriKhoLanhTamThoi ?? null);
  req.input('CollectedBy', sql.UniqueIdentifier, options.collectedBy);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);

  const res = await req.execute<{
    bloodBagId: string;
    maVachTuiMau: string;
    qrPayload: string;
    nhomMau: BloodType;
    rhFactor: RhFactor;
    theTich: number;
    ngayLayMau: Date;
    ngayHetHan: Date;
    trangThai: string;
    eventId: string;
    checkInId: string;
    stt: number;
  }>('dbo.usp_ProcessBloodBagStockIn');
  return res.recordset[0]!;
}

export async function updateMedicalRecordInDb(options: {
  input: EditMedicalRecordInput;
  actorId: string;
  ip: string | null;
}): Promise<{
  checkInId: string;
  eventId: string;
  stt: number;
  buocHienTai: CheckInStep;
  luongMauDangKy: number;
}> {
  const { input, actorId, ip } = options;
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, input.checkInId);
  req.input('ActorId', sql.UniqueIdentifier, actorId);
  req.input('HuyetApTamThu', sql.Int, input.huyetApTamThu ?? null);
  req.input('HuyetApTamTruong', sql.Int, input.huyetApTamTruong ?? null);
  req.input('NhipTim', sql.Int, input.nhipTim ?? null);
  req.input('CanNang', sql.Decimal(5, 2), input.canNang ?? null);
  req.input('TheTichDuocPhep', sql.Int, input.theTichDuocPhep ?? null);
  req.input('KetLuan', sql.VarChar(20), input.ketLuan ?? null);
  req.input('LyDo', sql.NVarChar(500), input.lyDo ?? null);
  req.input('Hemoglobin', sql.Decimal(4, 1), input.hemoglobin ?? null);
  req.input('HbsagTest', sql.VarChar(15), input.testHbsAg ?? null);
  req.input('HcvTest', sql.VarChar(15), input.testHCV ?? null);
  req.input('HivTest', sql.VarChar(15), input.testHIV ?? null);
  req.input('NhomMauXacNhan', sql.VarChar(2), input.nhomMauXacNhan ?? null);
  req.input('RhFactor', sql.Char(1), input.rhFactor ?? null);
  req.input('BuocHienTai', sql.VarChar(20), input.buocHienTai ?? null);
  req.input('TenBacSiKham', sql.NVarChar(150), input.tenBacSiKham ?? null);
  req.input('DiaChiIP', sql.VarChar(45), ip);

  const res = await req.execute<{
    id: string;
    eventId: string;
    stt: number;
    buocHienTai: CheckInStep;
    luongMauDangKy: number;
  }>('dbo.usp_EditMedicalRecord');

  const record = res.recordset[0]!;
  return {
    checkInId: record.id,
    eventId: record.eventId,
    stt: record.stt,
    buocHienTai: record.buocHienTai,
    luongMauDangKy: record.luongMauDangKy,
  };
}

export async function quickUpdateVolumeInDb(options: {
  checkInId: string;
  theTich: number;
  actorId: string;
  ip: string | null;
}) {
  const req = mainPool.request();
  req.input('CheckInId', sql.UniqueIdentifier, options.checkInId);
  req.input('TheTich', sql.Int, options.theTich);
  req.input('ActorId', sql.UniqueIdentifier, options.actorId);
  req.input('DiaChiIP', sql.VarChar(45), options.ip);
  const res = await req.execute<{
    id: string;
    eventId: string;
    stt: number;
    buocHienTai: CheckInStep;
    luongMauDangKy: number;
  }>('dbo.usp_QuickUpdateVolume');

  return res.recordset[0]!;
}
