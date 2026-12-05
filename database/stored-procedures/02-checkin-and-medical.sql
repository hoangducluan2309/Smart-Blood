-- ============================================================================
-- SMARTBLOOD - STORED PROCEDURES: PUBLIC CHECK-IN & MEDICAL WORKFLOW
-- ============================================================================

USE HienMauDB;
GO
IF DB_NAME() <> N'HienMauDB'
    THROW 51000, N'Wrong database context. Run the complete script against HienMauDB.', 1;
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- ----------------------------------------------------------------------------
-- usp_LookupDonorByCCCD: Tra cuu CCCD + ngay sinh, kiem tra chu ky 84 ngay
-- Khong tiet lo ho so ton tai neu ngay sinh khong khop
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_LookupDonorByCCCD
    @CCCD CHAR(12),
    @NgaySinh DATE = NULL,
    @MinIntervalDays INT = 84
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @DonorId UNIQUEIDENTIFIER;
    DECLARE @HoTen NVARCHAR(150);
    DECLARE @NgaySinhVal DATE;
    DECLARE @GioiTinh NVARCHAR(10);
    DECLARE @SoDienThoai VARCHAR(15);
    DECLARE @DiaChi NVARCHAR(300);
    DECLARE @NhomMau VARCHAR(2);
    DECLARE @RhFactor CHAR(1);
    DECLARE @LaNhomMauHiem BIT;

    SELECT
        @DonorId = id,
        @HoTen = hoTen,
        @NgaySinhVal = ngaySinh,
        @GioiTinh = gioiTinh,
        @SoDienThoai = CASE WHEN laNhomMauHiem = 1 THEN NULL ELSE soDienThoai END,
        @DiaChi = CASE WHEN laNhomMauHiem = 1 THEN NULL ELSE diaChi END,
        @NhomMau = nhomMau,
        @RhFactor = rhFactor,
        @LaNhomMauHiem = laNhomMauHiem
    FROM dbo.Donors
    WHERE cccd = @CCCD AND (@NgaySinh IS NULL OR ngaySinh = @NgaySinh);

    -- Khong co ho so hoac sai ngay sinh -> tra ve y het nguoi hien moi
    IF @DonorId IS NULL
    BEGIN
        SELECT
            CAST(0 AS BIT) AS matched,
            CAST(1 AS BIT) AS isNewDonor,
            CAST(1 AS BIT) AS eligible,
            CAST(NULL AS DATE) AS lastDonationDate,
            CAST(NULL AS DATE) AS nextEligibleDate,
            CAST(NULL AS INT) AS daysSinceLastDonation,
            CAST(NULL AS NVARCHAR(150)) AS hoTen,
            CAST(NULL AS DATE) AS ngaySinh,
            CAST(NULL AS NVARCHAR(10)) AS gioiTinh,
            CAST(NULL AS VARCHAR(15)) AS soDienThoai,
            CAST(NULL AS NVARCHAR(300)) AS diaChi,
            CAST(NULL AS VARCHAR(2)) AS nhomMau,
            CAST(NULL AS CHAR(1)) AS rhFactor,
            CAST(0 AS BIT) AS laNhomMauHiem;
        RETURN;
    END;

    -- Kiem tra do tuoi 18 - 60 theo Thong tu 26/2013/TT-BYT
    IF @NgaySinhVal IS NOT NULL
    BEGIN
        DECLARE @Age INT = DATEDIFF(YEAR, @NgaySinhVal, SYSUTCDATETIME()) -
            CASE WHEN (MONTH(@NgaySinhVal) > MONTH(SYSUTCDATETIME())) OR (MONTH(@NgaySinhVal) = MONTH(SYSUTCDATETIME()) AND DAY(@NgaySinhVal) > DAY(SYSUTCDATETIME())) THEN 1 ELSE 0 END;

        IF @Age < 18 OR @Age > 60
        BEGIN
            SELECT
                CAST(1 AS BIT) AS matched,
                CAST(0 AS BIT) AS isNewDonor,
                CAST(0 AS BIT) AS eligible,
                CAST(NULL AS DATE) AS lastDonationDate,
                CAST(NULL AS DATE) AS nextEligibleDate,
                CAST(NULL AS INT) AS daysSinceLastDonation,
                @HoTen AS hoTen,
                @NgaySinhVal AS ngaySinh,
                @GioiTinh AS gioiTinh,
                @SoDienThoai AS soDienThoai,
                @DiaChi AS diaChi,
                @NhomMau AS nhomMau,
                @RhFactor AS rhFactor,
                @LaNhomMauHiem AS laNhomMauHiem;
            RETURN;
        END;
    END;

    DECLARE @LastDonationUTC DATETIME2(3);
    SELECT @LastDonationUTC = MAX(ngayHien)
    FROM dbo.DonationHistory
    WHERE donorId = @DonorId AND trangThai = 'HOAN_THANH';

    IF @LastDonationUTC IS NOT NULL
    BEGIN
        DECLARE @TodayVN DATE = CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE);
        DECLARE @LastDateVN DATE = CAST(DATEADD(HOUR, 7, @LastDonationUTC) AS DATE);
        DECLARE @DaysElapsed INT = DATEDIFF(DAY, @LastDateVN, @TodayVN);
        DECLARE @NextEligible DATE = DATEADD(DAY, @MinIntervalDays, @LastDateVN);

        IF @DaysElapsed < @MinIntervalDays
        BEGIN
            SELECT
                CAST(1 AS BIT) AS matched,
                CAST(0 AS BIT) AS isNewDonor,
                CAST(0 AS BIT) AS eligible,
                @LastDateVN AS lastDonationDate,
                @NextEligible AS nextEligibleDate,
                @DaysElapsed AS daysSinceLastDonation,
                @HoTen AS hoTen,
                @NgaySinhVal AS ngaySinh,
                @GioiTinh AS gioiTinh,
                @SoDienThoai AS soDienThoai,
                @DiaChi AS diaChi,
                @NhomMau AS nhomMau,
                @RhFactor AS rhFactor,
                @LaNhomMauHiem AS laNhomMauHiem;
            RETURN;
        END;
    END;

    SELECT
        CAST(1 AS BIT) AS matched,
        CAST(0 AS BIT) AS isNewDonor,
        CAST(1 AS BIT) AS eligible,
        CAST(DATEADD(HOUR, 7, @LastDonationUTC) AS DATE) AS lastDonationDate,
        CAST(NULL AS DATE) AS nextEligibleDate,
        DATEDIFF(DAY, CAST(DATEADD(HOUR, 7, @LastDonationUTC) AS DATE), CAST(DATEADD(HOUR, 7, SYSUTCDATETIME()) AS DATE)) AS daysSinceLastDonation,
        @HoTen AS hoTen,
        @NgaySinhVal AS ngaySinh,
        @GioiTinh AS gioiTinh,
        @SoDienThoai AS soDienThoai,
        @DiaChi AS diaChi,
        @NhomMau AS nhomMau,
        @RhFactor AS rhFactor,
        @LaNhomMauHiem AS laNhomMauHiem;
END;
GO

-- ----------------------------------------------------------------------------
-- usp_SubmitDonorCheckIn: Dang ky check-in cong khai (Idempotent, chong ghi de)
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_SubmitDonorCheckIn
    @ClientRequestId UNIQUEIDENTIFIER,
    @EventId UNIQUEIDENTIFIER,
    @CCCD CHAR(12),
    @HoTen NVARCHAR(150),
    @NgaySinh DATE,
    @GioiTinh NVARCHAR(10),
    @SoDienThoai VARCHAR(15),
    @DiaChi NVARCHAR(300),
    @LuongMauDangKy INT,
    @DaDongYXuLyDuLieu BIT,
    @KhaiBaoSucKhoe NVARCHAR(1000),
    @TrackingToken VARCHAR(128),
    @MinIntervalDays INT = 84
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @DaDongYXuLyDuLieu <> 1
        THROW 50020, N'Cần đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023 trước khi đăng ký.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- 1. Idempotency: neu clientRequestId da ton tai -> tra ket qua cu
        IF EXISTS (SELECT 1 FROM dbo.DonorCheckIns WHERE clientRequestId = @ClientRequestId)
        BEGIN
        SELECT
            c.id AS checkInId,
            c.stt,
            c.thoiGianCheckIn,
            c.trackingToken,
            c.buocHienTai,
            d.id AS donorId,
            d.hoTen,
            d.laNhomMauHiem,
            d.nhomMau,
            d.rhFactor,
            CAST(1 AS BIT) AS isDuplicateRequest
        FROM dbo.DonorCheckIns c
        INNER JOIN dbo.Donors d ON d.id = c.donorId
        WHERE c.clientRequestId = @ClientRequestId;

            COMMIT TRANSACTION;
            RETURN;
        END;

        -- 2. Kiem tra su kien dang mo dung khung gio (UTC+7)
        DECLARE @NowVN DATETIME2(0) = DATEADD(HOUR, 7, SYSUTCDATETIME());
        DECLARE @TodayVN DATE = CAST(@NowVN AS DATE);
        DECLARE @CurrentTimeVN TIME(0) = CAST(@NowVN AS TIME(0));
        DECLARE @EventDate DATE;
        DECLARE @StartTime TIME(0);
        DECLARE @EndTime TIME(0);
        DECLARE @EventStatus VARCHAR(20);

        SELECT
            @EventDate = ngayToChuc,
            @StartTime = gioBatDau,
            @EndTime = gioKetThuc,
            @EventStatus = trangThai
        FROM dbo.DonationEvents WITH (UPDLOCK, ROWLOCK)
        WHERE id = @EventId;

        IF @EventStatus IS NULL
            THROW 50021, N'Không tìm thấy sự kiện hiến máu.', 1;

        IF @EventStatus IN ('COMPLETED', 'CANCELLED')
            THROW 50022, N'Sự kiện hiến máu đã kết thúc hoặc bị hủy.', 1;

        IF @TodayVN <> @EventDate OR @CurrentTimeVN < @StartTime OR @CurrentTimeVN > @EndTime
            THROW 50023, N'Ngoài khung giờ tiếp nhận của sự kiện hiến máu.', 1;

        -- 3. Kiem tra hoac tao ho so Donors
        DECLARE @DonorId UNIQUEIDENTIFIER;
        DECLARE @ExistingDOB DATE;
        DECLARE @IsRare BIT = 0;
        DECLARE @NhomMau VARCHAR(2) = NULL;
        DECLARE @RhFactor CHAR(1) = NULL;

        SELECT
            @DonorId = id,
            @ExistingDOB = ngaySinh,
            @IsRare = laNhomMauHiem,
            @NhomMau = nhomMau,
            @RhFactor = rhFactor
        FROM dbo.Donors WITH (UPDLOCK, ROWLOCK)
        WHERE cccd = @CCCD;

        -- Kiem tra do tuoi 18 - 60 theo Thong tu 26/2013/TT-BYT
        DECLARE @AgeCheck INT = DATEDIFF(YEAR, @NgaySinh, SYSUTCDATETIME()) -
            CASE WHEN (MONTH(@NgaySinh) > MONTH(SYSUTCDATETIME())) OR (MONTH(@NgaySinh) = MONTH(SYSUTCDATETIME()) AND DAY(@NgaySinh) > DAY(SYSUTCDATETIME())) THEN 1 ELSE 0 END;
        IF @AgeCheck < 18 OR @AgeCheck > 60
            THROW 50027, N'Người hiến máu phải từ đủ 18 tuổi đến 60 tuổi theo quy định của Bộ Y tế (Thông tư 26/2013/TT-BYT).', 1;

        IF @DonorId IS NULL
        BEGIN
            SET @DonorId = NEWID();
            INSERT INTO dbo.Donors (id, cccd, hoTen, ngaySinh, gioiTinh, soDienThoai, diaChi, laNhomMauHiem)
            VALUES (@DonorId, @CCCD, @HoTen, @NgaySinh, @GioiTinh, @SoDienThoai, @DiaChi, 0);
        END
        ELSE
        BEGIN
            IF @ExistingDOB <> @NgaySinh
                THROW 50024, N'Thông tin CCCD và ngày sinh không khớp hồ sơ. Vui lòng đối chiếu trực tiếp tại bàn tiếp nhận.', 1;

            -- Kiem tra lai chu ky 84 ngay tren server
            DECLARE @LastDonationUTC DATETIME2(3);
            SELECT @LastDonationUTC = MAX(ngayHien)
            FROM dbo.DonationHistory
            WHERE donorId = @DonorId AND trangThai = 'HOAN_THANH';

            IF @LastDonationUTC IS NOT NULL
            BEGIN
                DECLARE @LastDateVN DATE = CAST(DATEADD(HOUR, 7, @LastDonationUTC) AS DATE);
                DECLARE @DaysElapsed INT = DATEDIFF(DAY, @LastDateVN, @TodayVN);
                IF @DaysElapsed < @MinIntervalDays
                BEGIN
                    DECLARE @NextDateStr VARCHAR(10) = CONVERT(VARCHAR(10), DATEADD(DAY, @MinIntervalDays, @LastDateVN), 103);
                    DECLARE @Msg NVARCHAR(250) = CONCAT(N'Chưa đủ khoảng cách an toàn 84 ngày theo Thông tư 26/BYT. Ngày sớm nhất có thể hiến tiếp: ', @NextDateStr);
                    THROW 50025, @Msg, 1;
                END;
            END;

            -- Khong ghi de hoTen, ngaySinh, nhomMau; chi cap nhat lien he neu khong phai mau hiem
            IF @IsRare = 0
            BEGIN
                UPDATE dbo.Donors
                SET soDienThoai = @SoDienThoai,
                    diaChi = @DiaChi,
                    updatedAt = SYSUTCDATETIME()
                WHERE id = @DonorId;
            END;
        END;

        -- 4. Chong check-in trung trong cung su kien
        IF EXISTS (SELECT 1 FROM dbo.DonorCheckIns WHERE eventId = @EventId AND donorId = @DonorId)
            THROW 50026, N'Bạn đã đăng ký check-in tại sự kiện này rồi.', 1;

        -- 5. Cap STT nguyen tu bang bo dem 1 dong tren DonationEvents
        DECLARE @SttTable TABLE (newStt INT);
        UPDATE dbo.DonationEvents
        SET soThuTuHienTai = soThuTuHienTai + 1,
            trangThai = CASE WHEN trangThai = 'UPCOMING' THEN 'ACTIVE' ELSE trangThai END,
            updatedAt = SYSUTCDATETIME()
        OUTPUT inserted.soThuTuHienTai INTO @SttTable(newStt)
        WHERE id = @EventId;

        DECLARE @NewStt INT = (SELECT TOP 1 newStt FROM @SttTable);
        DECLARE @CheckInId UNIQUEIDENTIFIER = NEWID();
        DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();

        INSERT INTO dbo.DonorCheckIns (
            id, eventId, donorId, stt, clientRequestId, thoiGianCheckIn,
            luongMauDangKy, daDongYXuLyDuLieu, khaiBaoSucKhoe, buocHienTai, trackingToken,
            trangThaiDuyet
        )
        VALUES (
            @CheckInId, @EventId, @DonorId, @NewStt, @ClientRequestId, @NowUTC,
            @LuongMauDangKy, @DaDongYXuLyDuLieu, @KhaiBaoSucKhoe, 'CHO_KHAM', @TrackingToken,
            'CHO_DUYET'
        );

        COMMIT TRANSACTION;

        SELECT
            @CheckInId AS checkInId,
            @NewStt AS stt,
            @NowUTC AS thoiGianCheckIn,
            @TrackingToken AS trackingToken,
            'CHO_KHAM' AS buocHienTai,
            @DonorId AS donorId,
            @HoTen AS hoTen,
            @IsRare AS laNhomMauHiem,
            @NhomMau AS nhomMau,
            @RhFactor AS rhFactor,
            CAST(0 AS BIT) AS isDuplicateRequest;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_RecordClinicalExam: Buoc 1 - Kham sang loc lam sang & sinh hieu
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_RecordClinicalExam
    @CheckInId UNIQUEIDENTIFIER,
    @BacSiId UNIQUEIDENTIFIER,
    @HuyetApTamThu INT,
    @HuyetApTamTruong INT,
    @NhipTim INT,
    @CanNang DECIMAL(5, 2),
    @TheTichDuocPhep INT = NULL,
    @KetLuan VARCHAR(20),
    @LyDoTuChoi NVARCHAR(500) = NULL,
    @TenBacSiKham NVARCHAR(150) = NULL,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @CurrentStep VARCHAR(20);
        DECLARE @EventId UNIQUEIDENTIFIER;

        SELECT @CurrentStep = buocHienTai, @EventId = eventId
        FROM dbo.DonorCheckIns WITH (UPDLOCK, ROWLOCK)
        WHERE id = @CheckInId;

        IF @CurrentStep IS NULL
            THROW 50030, N'Không tìm thấy lượt check-in.', 1;

        IF @CurrentStep <> 'CHO_KHAM'
            THROW 50031, N'Lượt check-in không ở trạng thái chờ khám lâm sàng.', 1;

        IF @KetLuan = 'DAT' AND @TheTichDuocPhep IS NULL
            THROW 50032, N'Phải xác nhận thể tích máu được phép lấy khi đạt khám lâm sàng.', 1;

        INSERT INTO dbo.ClinicalExams (
            id, checkInId, bacSiId, huyetApTamThu, huyetApTamTruong,
            nhipTim, canNang, theTichDuocPhep, ketLuan, lyDoTuChoi, tenBacSiKham
        )
        VALUES (
            NEWID(), @CheckInId, @BacSiId, @HuyetApTamThu, @HuyetApTamTruong,
            @NhipTim, @CanNang, CASE WHEN @KetLuan = 'DAT' THEN @TheTichDuocPhep ELSE NULL END,
            @KetLuan, CASE WHEN @KetLuan = 'TAM_HOAN' THEN @LyDoTuChoi ELSE NULL END, @TenBacSiKham
        );

        DECLARE @NextStep VARCHAR(20) = CASE WHEN @KetLuan = 'DAT' THEN 'CHO_XET_NGHIEM' ELSE 'TAM_HOAN' END;

        UPDATE dbo.DonorCheckIns
        SET buocHienTai = @NextStep,
            lyDoTamHoan = CASE WHEN @KetLuan = 'TAM_HOAN' THEN @LyDoTuChoi ELSE NULL END,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @CheckInId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'checkInId=', @CheckInId,
            N'; ketLuan=', @KetLuan,
            CASE WHEN @TenBacSiKham IS NOT NULL THEN CONCAT(N'; bacSi=', @TenBacSiKham) ELSE N'' END
        );
        EXEC dbo.usp_WriteAuditLog @BacSiId, 'CLINICAL_EXAM', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT id AS checkInId, eventId, stt, buocHienTai
        FROM dbo.DonorCheckIns
        WHERE id = @CheckInId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_RecordScreeningTest: Buoc 2 - Xet nghiem nhanh mao mach & ghi nhom mau so bo
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_RecordScreeningTest
    @CheckInId UNIQUEIDENTIFIER,
    @KyThuatVienId UNIQUEIDENTIFIER,
    @Hemoglobin DECIMAL(4, 1),
    @HbsagTest VARCHAR(15),
    @HcvTest VARCHAR(15),
    @HivTest VARCHAR(15),
    @NhomMauSoBo VARCHAR(2),
    @RhFactorSoBo CHAR(1),
    @KetLuan VARCHAR(20),
    @LyDoTamHoan NVARCHAR(500) = NULL,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @CurrentStep VARCHAR(20);
        DECLARE @DonorId UNIQUEIDENTIFIER;

        SELECT @CurrentStep = buocHienTai, @DonorId = donorId
        FROM dbo.DonorCheckIns WITH (UPDLOCK, ROWLOCK)
        WHERE id = @CheckInId;

        IF @CurrentStep IS NULL
            THROW 50030, N'Không tìm thấy lượt check-in.', 1;

        IF @CurrentStep <> 'CHO_XET_NGHIEM'
            THROW 50033, N'Lượt check-in không ở trạng thái chờ xét nghiệm nhanh.', 1;

        INSERT INTO dbo.ScreeningTests (
            id, checkInId, kyThuatVienId, hemoglobin, hbsagTest,
            hcvTest, hivTest, nhomMauSoBo, rhFactorSoBo, ketLuan
        )
        VALUES (
            NEWID(), @CheckInId, @KyThuatVienId, @Hemoglobin, @HbsagTest,
            @HcvTest, @HivTest, @NhomMauSoBo, @RhFactorSoBo, @KetLuan
        );

        -- Ghi nhom mau so bo; danh dau nhom mau hiem neu Rh- (du lieu lien he se chuyen vao Vault o service)
        DECLARE @IsRare BIT = CASE WHEN @RhFactorSoBo = '-' THEN 1 ELSE 0 END;
        UPDATE dbo.Donors
        SET nhomMau = @NhomMauSoBo,
            rhFactor = @RhFactorSoBo,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @DonorId;

        DECLARE @NextStep VARCHAR(20) = CASE WHEN @KetLuan = 'DAT' THEN 'CHO_LAY_MAU' ELSE 'TAM_HOAN' END;

        UPDATE dbo.DonorCheckIns
        SET buocHienTai = @NextStep,
            lyDoTamHoan = CASE WHEN @KetLuan = 'TAM_HOAN' THEN @LyDoTamHoan ELSE NULL END,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @CheckInId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'checkInId=', @CheckInId, N'; ketLuan=', @KetLuan);
        EXEC dbo.usp_WriteAuditLog @KyThuatVienId, 'RAPID_SCREENING_TEST', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            c.id AS checkInId,
            c.eventId,
            c.stt,
            c.buocHienTai,
            @DonorId AS donorId,
            @IsRare AS isRareBloodCandidate
        FROM dbo.DonorCheckIns c
        WHERE c.id = @CheckInId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_ProcessBloodBagStockIn: Buoc 3 & 4 - Lay mau, sinh ma tui & nhap kho QUARANTINE
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_ProcessBloodBagStockIn
    @CheckInId UNIQUEIDENTIFIER,
    @TheTichThucTe INT,
    @ViTriKhoLanhTamThoi NVARCHAR(100) = NULL,
    @CollectedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @CurrentStep VARCHAR(20);
        DECLARE @DonorId UNIQUEIDENTIFIER;
        DECLARE @EventId UNIQUEIDENTIFIER;
        DECLARE @EventYear INT;
        DECLARE @Stt INT;
        DECLARE @NhomMau VARCHAR(2);
        DECLARE @RhFactor CHAR(1);

        SELECT
            @CurrentStep = c.buocHienTai,
            @DonorId = c.donorId,
            @EventId = c.eventId,
            @EventYear = YEAR(e.ngayToChuc),
            @Stt = c.stt,
            @NhomMau = d.nhomMau,
            @RhFactor = d.rhFactor
        FROM dbo.DonorCheckIns c WITH (UPDLOCK, ROWLOCK)
        INNER JOIN dbo.Donors d ON d.id = c.donorId
        INNER JOIN dbo.DonationEvents e ON e.id = c.eventId
        WHERE c.id = @CheckInId;

        IF @CurrentStep IS NULL
            THROW 50030, N'Không tìm thấy lượt check-in.', 1;

        IF @CurrentStep <> 'CHO_LAY_MAU'
            THROW 50034, N'Lượt check-in không ở trạng thái chờ lấy máu.', 1;

        IF @NhomMau IS NULL OR @RhFactor IS NULL
            THROW 50035, N'Chưa có nhóm máu sơ bộ từ xét nghiệm nhanh.', 1;

        DECLARE @RegistrationNumber VARCHAR(10) = RIGHT(CONCAT('0000000000', @Stt), 10);
        DECLARE @MaVach VARCHAR(60) = CONCAT(
            'BAG-', @EventYear, '-', @RegistrationNumber, '-',
            REPLACE(CONVERT(CHAR(36), @EventId), '-', '')
        );
        DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();
        DECLARE @ExpiryUTC DATETIME2(3) = DATEADD(DAY, 35, @NowUTC);
        DECLARE @BagId UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.BloodBags (
            id, checkInId, maVachTuiMau, qrCode, nhomMau, rhFactor,
            theTich, ngayLayMau, ngayHetHan, trangThai, viTriKhoLanh
        )
        VALUES (
            @BagId, @CheckInId, @MaVach, @MaVach, @NhomMau, @RhFactor,
            @TheTichThucTe, @NowUTC, @ExpiryUTC, 'QUARANTINE', @ViTriKhoLanhTamThoi
        );

        INSERT INTO dbo.DonationHistory (
            id, donorId, checkInId, bloodBagId, ngayHien, theTich, trangThai
        )
        VALUES (
            NEWID(), @DonorId, @CheckInId, @BagId, @NowUTC, @TheTichThucTe, 'HOAN_THANH'
        );

        UPDATE dbo.DonorCheckIns
        SET buocHienTai = 'HOAN_THANH',
            updatedAt = @NowUTC
        WHERE id = @CheckInId;

        UPDATE dbo.DonationEvents
        SET soLuongThucTe = soLuongThucTe + 1,
            updatedAt = @NowUTC
        WHERE id = @EventId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'bagId=', @BagId, N'; maVach=', @MaVach, N'; status=QUARANTINE');
        EXEC dbo.usp_WriteAuditLog @CollectedBy, 'COLLECT_BLOOD_BAG', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            @BagId AS bloodBagId,
            @MaVach AS maVachTuiMau,
            @MaVach AS qrPayload,
            @NhomMau AS nhomMau,
            @RhFactor AS rhFactor,
            @TheTichThucTe AS theTich,
            @NowUTC AS ngayLayMau,
            @ExpiryUTC AS ngayHetHan,
            'QUARANTINE' AS trangThai,
            @EventId AS eventId,
            @CheckInId AS checkInId,
            @Stt AS stt;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* =====================================================================
   5. dbo.usp_QuickUpdateVolume
   Cap nhat nhanh luong mau can hien (250 / 350 / 450 ml) tai buoc CHO_LAY_MAU
   ===================================================================== */
CREATE OR ALTER PROCEDURE dbo.usp_QuickUpdateVolume
    @CheckInId UNIQUEIDENTIFIER,
    @TheTich INT,
    @ActorId UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @TheTich NOT IN (250, 350, 450)
        THROW 50040, N'Lượng máu phải là 250, 350 hoặc 450 ml.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.DonorCheckIns
        SET luongMauDangKy = @TheTich,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @CheckInId AND buocHienTai IN ('CHO_KHAM', 'CHO_XET_NGHIEM', 'CHO_LAY_MAU');

        IF @@ROWCOUNT = 0
            THROW 50041, N'Lượt tiếp nhận không tồn tại hoặc đã hoàn tất/tạm hoãn.', 1;

        UPDATE dbo.ClinicalExams
        SET theTichDuocPhep = @TheTich
        WHERE checkInId = @CheckInId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'checkInId=', @CheckInId, N'; theTich=', @TheTich);
        EXEC dbo.usp_WriteAuditLog @ActorId, 'QUICK_UPDATE_VOLUME', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            c.id,
            c.eventId,
            c.stt,
            c.buocHienTai,
            c.luongMauDangKy
        FROM dbo.DonorCheckIns c
        WHERE c.id = @CheckInId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

/* =====================================================================
   6. dbo.usp_EditMedicalRecord
   Chinh sua thong tin y te: the tich, ket luan, sinh hieu, buoc hien tai
   ===================================================================== */
CREATE OR ALTER PROCEDURE dbo.usp_EditMedicalRecord
    @CheckInId UNIQUEIDENTIFIER,
    @ActorId UNIQUEIDENTIFIER,
    @HuyetApTamThu INT = NULL,
    @HuyetApTamTruong INT = NULL,
    @NhipTim INT = NULL,
    @CanNang DECIMAL(5,2) = NULL,
    @TheTichDuocPhep INT = NULL,
    @KetLuan VARCHAR(20) = NULL,
    @LyDo NVARCHAR(500) = NULL,
    @Hemoglobin DECIMAL(4,1) = NULL,
    @HbsagTest VARCHAR(15) = NULL,
    @HcvTest VARCHAR(15) = NULL,
    @HivTest VARCHAR(15) = NULL,
    @NhomMauXacNhan VARCHAR(2) = NULL,
    @RhFactor CHAR(1) = NULL,
    @BuocHienTai VARCHAR(20) = NULL,
    @LuongMauDangKy INT = NULL,
    @TenBacSiKham NVARCHAR(150) = NULL,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.DonorCheckIns WHERE id = @CheckInId)
            THROW 50042, N'Không tìm thấy lượt tiếp nhận cần sửa thông tin.', 1;

        UPDATE dbo.DonorCheckIns
        SET
            luongMauDangKy = COALESCE(@LuongMauDangKy, @TheTichDuocPhep, luongMauDangKy),
            buocHienTai = COALESCE(@BuocHienTai, buocHienTai),
            lyDoTamHoan = CASE
                WHEN @BuocHienTai IS NOT NULL AND @BuocHienTai <> 'TAM_HOAN' THEN NULL
                ELSE COALESCE(@LyDo, lyDoTamHoan)
            END,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @CheckInId;

        UPDATE dbo.ClinicalExams
        SET
            theTichDuocPhep = COALESCE(@TheTichDuocPhep, theTichDuocPhep),
            huyetApTamThu = COALESCE(@HuyetApTamThu, huyetApTamThu),
            huyetApTamTruong = COALESCE(@HuyetApTamTruong, huyetApTamTruong),
            nhipTim = COALESCE(@NhipTim, nhipTim),
            canNang = COALESCE(@CanNang, canNang),
            ketLuan = COALESCE(@KetLuan, ketLuan),
            tenBacSiKham = COALESCE(@TenBacSiKham, tenBacSiKham),
            lyDoTuChoi = CASE
                WHEN @KetLuan = 'DAT' THEN NULL
                ELSE COALESCE(@LyDo, lyDoTuChoi)
            END
        WHERE checkInId = @CheckInId;

        UPDATE dbo.ScreeningTests
        SET
            hemoglobin = COALESCE(@Hemoglobin, hemoglobin),
            hbsagTest = COALESCE(@HbsagTest, hbsagTest),
            hcvTest = COALESCE(@HcvTest, hcvTest),
            hivTest = COALESCE(@HivTest, hivTest),
            nhomMauSoBo = COALESCE(@NhomMauXacNhan, nhomMauSoBo),
            rhFactorSoBo = COALESCE(@RhFactor, rhFactorSoBo)
        WHERE checkInId = @CheckInId;

        UPDATE d
        SET nhomMau = COALESCE(@NhomMauXacNhan, d.nhomMau),
            rhFactor = COALESCE(@RhFactor, d.rhFactor),
            updatedAt = SYSUTCDATETIME()
        FROM dbo.Donors d
        INNER JOIN dbo.DonorCheckIns c ON c.donorId = d.id
        WHERE c.id = @CheckInId
          AND EXISTS (SELECT 1 FROM dbo.ScreeningTests st WHERE st.checkInId = c.id);

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'checkInId=', @CheckInId, N'; buoc=', @BuocHienTai,
            N'; theTich=', COALESCE(@LuongMauDangKy, @TheTichDuocPhep)
        );
        EXEC dbo.usp_WriteAuditLog @ActorId, 'EDIT_MEDICAL_RECORD', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            c.id,
            c.eventId,
            c.stt,
            c.buocHienTai,
            c.luongMauDangKy
        FROM dbo.DonorCheckIns c
        WHERE c.id = @CheckInId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
