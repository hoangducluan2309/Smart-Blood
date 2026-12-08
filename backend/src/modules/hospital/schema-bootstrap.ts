import { mainPool } from '../../config/database.js';
import { logger } from '../../shared/logger.js';

export interface EmergencySchemaCapabilities {
  hasColumns: boolean;
  hasRespondProc: boolean;
  hasEscalateProc: boolean;
}

let cachedCapabilities: EmergencySchemaCapabilities | null = null;

async function probeCapabilities(): Promise<EmergencySchemaCapabilities> {
  const res = await mainPool.request().query<{
    hasColumns: number;
    hasRespondProc: number;
    hasEscalateProc: number;
  }>(`
    SELECT
      CASE
        WHEN COL_LENGTH(N'dbo.EmergencyRequests', N'phanHoiKhoMau') IS NOT NULL
         AND COL_LENGTH(N'dbo.EmergencyRequests', N'ghiChuPhanHoi') IS NOT NULL
         AND COL_LENGTH(N'dbo.EmergencyRequests', N'thoiGianPhanHoi') IS NOT NULL
         AND COL_LENGTH(N'dbo.EmergencyRequests', N'nguoiPhanHoiId') IS NOT NULL
         AND COL_LENGTH(N'dbo.EmergencyRequests', N'thoiGianBaoLanhDao') IS NOT NULL
        THEN 1 ELSE 0
      END AS hasColumns,
      CASE WHEN OBJECT_ID(N'dbo.usp_RespondEmergencyRequest', N'P') IS NOT NULL
        THEN 1 ELSE 0 END AS hasRespondProc,
      CASE WHEN OBJECT_ID(N'dbo.usp_MarkEmergencyLeaderEscalated', N'P') IS NOT NULL
        THEN 1 ELSE 0 END AS hasEscalateProc;
  `);

  const row = res.recordset[0];
  return {
    hasColumns: row?.hasColumns === 1,
    hasRespondProc: row?.hasRespondProc === 1,
    hasEscalateProc: row?.hasEscalateProc === 1,
  };
}

const ALTER_COLUMNS_BATCH = `
IF COL_LENGTH(N'dbo.EmergencyRequests', N'phanHoiKhoMau') IS NULL
BEGIN
    ALTER TABLE dbo.EmergencyRequests
        ADD phanHoiKhoMau VARCHAR(20) NULL
            CONSTRAINT chk_EmergencyRequests_phanHoi CHECK (
                phanHoiKhoMau IS NULL OR phanHoiKhoMau IN ('CON_MAU', 'HET_MAU')
            );
END;
IF COL_LENGTH(N'dbo.EmergencyRequests', N'ghiChuPhanHoi') IS NULL
BEGIN
    ALTER TABLE dbo.EmergencyRequests ADD ghiChuPhanHoi NVARCHAR(500) NULL;
END;
IF COL_LENGTH(N'dbo.EmergencyRequests', N'thoiGianPhanHoi') IS NULL
BEGIN
    ALTER TABLE dbo.EmergencyRequests ADD thoiGianPhanHoi DATETIME2(3) NULL;
END;
IF COL_LENGTH(N'dbo.EmergencyRequests', N'nguoiPhanHoiId') IS NULL
BEGIN
    ALTER TABLE dbo.EmergencyRequests ADD nguoiPhanHoiId UNIQUEIDENTIFIER NULL;
    ALTER TABLE dbo.EmergencyRequests
        ADD CONSTRAINT fk_EmergencyRequests_Responder FOREIGN KEY (nguoiPhanHoiId) REFERENCES dbo.Users(id);
END;
IF COL_LENGTH(N'dbo.EmergencyRequests', N'thoiGianBaoLanhDao') IS NULL
BEGIN
    ALTER TABLE dbo.EmergencyRequests ADD thoiGianBaoLanhDao DATETIME2(3) NULL;
END;
`;

const CREATE_RESPOND_PROC_BATCH = `
CREATE OR ALTER PROCEDURE dbo.usp_RespondEmergencyRequest
    @EmergencyRequestId UNIQUEIDENTIFIER,
    @StaffUserId UNIQUEIDENTIFIER,
    @PhanHoiKhoMau VARCHAR(20),
    @GhiChuPhanHoi NVARCHAR(500) = NULL,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @PhanHoiKhoMau NOT IN ('CON_MAU', 'HET_MAU')
            THROW 50058, N'Trạng thái phản hồi kho máu phải là CON_MAU hoặc HET_MAU.', 1;

        DECLARE @Status VARCHAR(25);
        SELECT @Status = trangThaiXuLy
        FROM dbo.EmergencyRequests WITH (UPDLOCK, ROWLOCK)
        WHERE id = @EmergencyRequestId;

        IF @Status IS NULL
            THROW 50051, N'Không tìm thấy lệnh cấp cứu.', 1;

        IF @Status IN ('COMPLETED', 'CANCELLED')
            THROW 50059, N'Lệnh SOS đã đóng, không thể gửi phản hồi thêm.', 1;

        DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();
        DECLARE @CleanNote NVARCHAR(500) = NULLIF(LTRIM(RTRIM(@GhiChuPhanHoi)), N'');

        UPDATE dbo.EmergencyRequests
        SET phanHoiKhoMau = @PhanHoiKhoMau,
            ghiChuPhanHoi = @CleanNote,
            thoiGianPhanHoi = @NowUTC,
            nguoiPhanHoiId = @StaffUserId,
            trangThaiXuLy = CASE WHEN trangThaiXuLy = 'PENDING' THEN 'ACKNOWLEDGED' ELSE trangThaiXuLy END,
            thoiGianXacNhan = COALESCE(thoiGianXacNhan, @NowUTC),
            nguoiXacNhanId = COALESCE(nguoiXacNhanId, @StaffUserId),
            updatedAt = @NowUTC
        WHERE id = @EmergencyRequestId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'emergencyId=', @EmergencyRequestId,
            N'; stockStatus=', @PhanHoiKhoMau,
            CASE WHEN @CleanNote IS NOT NULL THEN CONCAT(N'; note=', LEFT(@CleanNote, 200)) ELSE N'' END
        );
        EXEC dbo.usp_WriteAuditLog @StaffUserId, 'EMERGENCY_STOCK_RESPONDED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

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
            e.nguoiXacNhanId,
            e.phanHoiKhoMau,
            e.ghiChuPhanHoi,
            e.thoiGianPhanHoi,
            respUser.email AS nguoiPhanHoiEmail,
            e.thoiGianBaoLanhDao,
            e.createdAt
        FROM dbo.EmergencyRequests e
        INNER JOIN dbo.Hospitals h ON h.id = e.hospitalId
        LEFT JOIN dbo.Users respUser ON respUser.id = e.nguoiPhanHoiId
        WHERE e.id = @EmergencyRequestId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
`;

const CREATE_ESCALATE_PROC_BATCH = `
CREATE OR ALTER PROCEDURE dbo.usp_MarkEmergencyLeaderEscalated
    @EmergencyRequestId UNIQUEIDENTIFIER,
    @RecipientEmails NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(25);
        DECLARE @AckTime DATETIME2(3);
        DECLARE @StockResp VARCHAR(20);
        DECLARE @EscalatedTime DATETIME2(3);

        SELECT
            @Status = trangThaiXuLy,
            @AckTime = thoiGianXacNhan,
            @StockResp = phanHoiKhoMau,
            @EscalatedTime = thoiGianBaoLanhDao
        FROM dbo.EmergencyRequests WITH (UPDLOCK, ROWLOCK)
        WHERE id = @EmergencyRequestId;

        IF @Status = 'PENDING' AND @AckTime IS NULL AND @StockResp IS NULL AND @EscalatedTime IS NULL
        BEGIN
            DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();
            UPDATE dbo.EmergencyRequests
            SET thoiGianBaoLanhDao = @NowUTC,
                updatedAt = @NowUTC
            WHERE id = @EmergencyRequestId;

            DECLARE @LogDetail NVARCHAR(500) = CONCAT(
                N'emergencyId=', @EmergencyRequestId,
                N'; recipients=', COALESCE(LEFT(@RecipientEmails, 300), N'')
            );
            EXEC dbo.usp_WriteAuditLog NULL, 'EMERGENCY_LEADER_ESCALATED', @LogDetail, NULL;

            COMMIT TRANSACTION;
            SELECT CAST(1 AS BIT) AS marked, @NowUTC AS thoiGianBaoLanhDao;
            RETURN;
        END;

        COMMIT TRANSACTION;
        SELECT CAST(0 AS BIT) AS marked, @EscalatedTime AS thoiGianBaoLanhDao;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
`;

export async function ensureEmergencyResponseSchema(): Promise<EmergencySchemaCapabilities> {
  try {
    let caps = await probeCapabilities();
    if (caps.hasColumns && caps.hasRespondProc && caps.hasEscalateProc) {
      cachedCapabilities = caps;
      return caps;
    }

    if (!caps.hasColumns) {
      await mainPool.request().batch(ALTER_COLUMNS_BATCH);
    }
    if (!caps.hasRespondProc) {
      await mainPool.request().batch(CREATE_RESPOND_PROC_BATCH);
    }
    if (!caps.hasEscalateProc) {
      await mainPool.request().batch(CREATE_ESCALATE_PROC_BATCH);
    }

    caps = await probeCapabilities();
    cachedCapabilities = caps;
    logger.info('emergency_schema_auto_migrated', { ...caps });
    return caps;
  } catch (err) {
    logger.warn('emergency_schema_auto_migrate_skipped', {
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    try {
      cachedCapabilities = await probeCapabilities();
    } catch {
      cachedCapabilities = {
        hasColumns: false,
        hasRespondProc: false,
        hasEscalateProc: false,
      };
    }
    return cachedCapabilities;
  }
}

export async function getEmergencySchemaCapabilities(): Promise<EmergencySchemaCapabilities> {
  if (cachedCapabilities) {
    return cachedCapabilities;
  }
  return ensureEmergencyResponseSchema();
}
