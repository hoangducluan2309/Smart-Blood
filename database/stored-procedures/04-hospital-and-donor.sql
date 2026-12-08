-- ============================================================================
-- SMARTBLOOD - STORED PROCEDURES: HOSPITAL DISPATCH, EMERGENCY 115 & DONOR AUTH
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
-- usp_CreateEmergencyRequest: Benh vien hoac Admin phat lenh cap cuu hoa toc
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_CreateEmergencyRequest
    @RequesterUserId UNIQUEIDENTIFIER,
    @MaBenhAn NVARCHAR(50),
    @NhomMauCan VARCHAR(2),
    @RhFactor CHAR(1),
    @SoLuongTui INT,
    @MucDoKhan VARCHAR(20),
    @DiaChiIP VARCHAR(45) = NULL,
    @HospitalId UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @RequesterRole VARCHAR(20);
        DECLARE @RequesterHospitalId UNIQUEIDENTIFIER;
        DECLARE @TenBenhVien NVARCHAR(200);

        SELECT @RequesterRole = u.vaiTro, @RequesterHospitalId = u.hospitalId
        FROM dbo.Users u
        WHERE u.id = @RequesterUserId AND u.trangThai = 'ACTIVE';

        IF @RequesterRole IS NULL
            THROW 50050, N'Tài khoản không gắn với bệnh viện hợp lệ.', 1;

        IF @RequesterRole = 'HOSPITAL_STAFF'
        BEGIN
            IF @RequesterHospitalId IS NULL
                THROW 50050, N'Tài khoản không gắn với bệnh viện hợp lệ.', 1;
            IF @HospitalId IS NOT NULL AND @HospitalId <> @RequesterHospitalId
                THROW 50050, N'Tài khoản bệnh viện không được phát lệnh thay bệnh viện khác.', 1;
            SET @HospitalId = @RequesterHospitalId;
        END
        ELSE IF @RequesterRole = 'ADMIN'
        BEGIN
            IF @HospitalId IS NULL
                THROW 50050, N'Admin phải chọn bệnh viện cần hỗ trợ.', 1;
            IF @HospitalId NOT IN (
                '11111111-1111-1111-1111-111111111101',
                '11111111-1111-1111-1111-111111111102'
            )
                THROW 50057, N'Chỉ hỗ trợ SOS cho Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.', 1;
        END
        ELSE
            THROW 50050, N'Tài khoản không được phép phát lệnh SOS.', 1;

        SELECT @TenBenhVien = tenBenhVien
        FROM dbo.Hospitals
        WHERE id = @HospitalId AND trangThaiHopTac = 'ACTIVE';

        IF @TenBenhVien IS NULL
            THROW 50052, N'Bệnh viện tiếp nhận không tồn tại hoặc ngừng hợp tác.', 1;

        DECLARE @RequestId UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.EmergencyRequests (
            id, hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan,
            rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy
        )
        VALUES (
            @RequestId, @HospitalId, @RequesterUserId, @MaBenhAn, @NhomMauCan,
            @RhFactor, @SoLuongTui, @MucDoKhan, 'PENDING'
        );

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'emergencyId=', @RequestId,
            N'; hospitalId=', @HospitalId,
            N'; blood=', @NhomMauCan, @RhFactor,
            N'; units=', @SoLuongTui,
            N'; level=', @MucDoKhan
        );
        EXEC dbo.usp_WriteAuditLog @RequesterUserId, 'EMERGENCY_ALERT_CREATED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            e.id, e.hospitalId, @TenBenhVien AS tenBenhVien, e.maBenhAn,
            e.nhomMauCan, e.rhFactor, e.soLuongTui, e.mucDoKhan,
            e.trangThaiXuLy, e.createdAt
        FROM dbo.EmergencyRequests e
        WHERE e.id = @RequestId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_AcknowledgeEmergencyRequest: Hoi CTD xac nhan da nhan lenh cap cuu
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_AcknowledgeEmergencyRequest
    @EmergencyRequestId UNIQUEIDENTIFIER,
    @StaffUserId UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @Status VARCHAR(25);
        SELECT @Status = trangThaiXuLy
        FROM dbo.EmergencyRequests WITH (UPDLOCK, ROWLOCK)
        WHERE id = @EmergencyRequestId;

        IF @Status IS NULL
            THROW 50051, N'Không tìm thấy lệnh cấp cứu.', 1;

        IF @Status = 'PENDING'
        BEGIN
            UPDATE dbo.EmergencyRequests
            SET trangThaiXuLy = 'ACKNOWLEDGED',
                thoiGianXacNhan = SYSUTCDATETIME(),
                nguoiXacNhanId = @StaffUserId,
                updatedAt = SYSUTCDATETIME()
            WHERE id = @EmergencyRequestId;
        END;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'emergencyId=', @EmergencyRequestId);
        EXEC dbo.usp_WriteAuditLog @StaffUserId, 'EMERGENCY_ACKNOWLEDGED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT id, trangThaiXuLy, thoiGianXacNhan, nguoiXacNhanId
        FROM dbo.EmergencyRequests
        WHERE id = @EmergencyRequestId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_RespondEmergencyRequest: Nhan vien Hoi CTD / Admin phan hoi CON_MAU / HET_MAU
-- ----------------------------------------------------------------------------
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
GO

-- ----------------------------------------------------------------------------
-- usp_MarkEmergencyLeaderEscalated: Danh dau da gui email khan cho lanh dao sau 2 phut
-- ----------------------------------------------------------------------------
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
GO

-- ----------------------------------------------------------------------------
-- usp_DispatchBloodBagsFEFO: Xuat kho FEFO voi UPDLOCK, ROWLOCK, READPAST
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_DispatchBloodBagsFEFO
    @HospitalId UNIQUEIDENTIFIER,
    @BloodType VARCHAR(2),
    @RhFactor CHAR(1),
    @UnitsNeeded INT,
    @BienSoXe NVARCHAR(20),
    @TaiXeHotline VARCHAR(15),
    @EmergencyRequestId UNIQUEIDENTIFIER = NULL,
    @DispatchedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = @HospitalId AND trangThaiHopTac = 'ACTIVE')
            THROW 50052, N'Bệnh viện tiếp nhận không tồn tại hoặc ngừng hợp tác.', 1;

        IF @HospitalId NOT IN (
            '11111111-1111-1111-1111-111111111101',
            '11111111-1111-1111-1111-111111111102'
        )
            THROW 50057, N'Chỉ hỗ trợ điều phối giữa Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.', 1;

        DECLARE @DispatchId UNIQUEIDENTIFIER = NEWID();
        DECLARE @SelectedBags TABLE (
            BagId UNIQUEIDENTIFIER,
            MaVachTuiMau VARCHAR(60),
            NgayHetHan DATETIME2(3)
        );

        -- Chon tui can han nhat, khoa dong; READPAST bo qua dong dang bi giao dich khac khoa
        INSERT INTO @SelectedBags (BagId, MaVachTuiMau, NgayHetHan)
        SELECT TOP (@UnitsNeeded) id, maVachTuiMau, ngayHetHan
        FROM dbo.BloodBags WITH (UPDLOCK, ROWLOCK, READPAST)
        WHERE nhomMau = @BloodType
          AND rhFactor = @RhFactor
          AND trangThai = 'IN_STOCK'
          AND ngayHetHan > SYSUTCDATETIME()
        ORDER BY ngayHetHan ASC;

        IF (SELECT COUNT(*) FROM @SelectedBags) < @UnitsNeeded
            THROW 50001, N'Không đủ lượng máu tồn kho đạt chuẩn theo yêu cầu!', 1;

        INSERT INTO dbo.HospitalDispatches (
            id, hospitalId, emergencyRequestId, bienSoXe,
            taiXeHotline, thoiGianXuatKho, trangThaiGiao, dispatchedBy
        )
        VALUES (
            @DispatchId, @HospitalId, @EmergencyRequestId, @BienSoXe,
            @TaiXeHotline, SYSUTCDATETIME(), 'IN_TRANSIT', @DispatchedBy
        );

        INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId)
        SELECT NEWID(), @DispatchId, BagId FROM @SelectedBags;

        UPDATE dbo.BloodBags
        SET trangThai = 'IN_TRANSIT',
            destinationHospitalId = @HospitalId,
            updatedAt = SYSUTCDATETIME()
        WHERE id IN (SELECT BagId FROM @SelectedBags);

        IF @EmergencyRequestId IS NOT NULL
        BEGIN
            UPDATE dbo.EmergencyRequests
            SET trangThaiXuLy = 'DISPATCHED',
                thoiGianXacNhan = COALESCE(thoiGianXacNhan, SYSUTCDATETIME()),
                nguoiXacNhanId = COALESCE(nguoiXacNhanId, @DispatchedBy),
                phanHoiKhoMau = COALESCE(phanHoiKhoMau, 'CON_MAU'),
                thoiGianPhanHoi = COALESCE(thoiGianPhanHoi, SYSUTCDATETIME()),
                nguoiPhanHoiId = COALESCE(nguoiPhanHoiId, @DispatchedBy),
                updatedAt = SYSUTCDATETIME()
            WHERE id = @EmergencyRequestId;
        END;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'dispatchId=', @DispatchId,
            N'; hospitalId=', @HospitalId,
            N'; blood=', @BloodType, @RhFactor,
            N'; units=', @UnitsNeeded
        );
        EXEC dbo.usp_WriteAuditLog @DispatchedBy, 'DISPATCH_BLOOD_FEFO', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @DispatchId AS dispatchId, @HospitalId AS hospitalId, @BienSoXe AS bienSoXe, @TaiXeHotline AS taiXeHotline;
        SELECT BagId AS bagId, MaVachTuiMau AS maVachTuiMau, NgayHetHan AS ngayHetHan FROM @SelectedBags;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_DispatchSingleBloodBagFEFO: Dieu phoi mot tui giua kho trung tam, benh vien hoac noi nhan tuy chon
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_DispatchSingleBloodBagFEFO
    @BagId UNIQUEIDENTIFIER,
    @DestinationHospitalId UNIQUEIDENTIFIER = NULL,
    @DestinationName NVARCHAR(250) = NULL,
    @BienSoXe NVARCHAR(20),
    @TaiXeHotline VARCHAR(15),
    @DispatchedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @ActorRole VARCHAR(30);
        DECLARE @SourceHospitalId UNIQUEIDENTIFIER;
        DECLARE @SourceHospitalName NVARCHAR(200);
        DECLARE @DestinationHospitalName NVARCHAR(250);
        DECLARE @CleanDestName NVARCHAR(250) = NULLIF(LTRIM(RTRIM(@DestinationName)), N'');
        DECLARE @DispatchStatus VARCHAR(20);
        DECLARE @NextBagDestId UNIQUEIDENTIFIER;
        DECLARE @BagCode VARCHAR(60);
        DECLARE @BloodType VARCHAR(2);
        DECLARE @RhFactor CHAR(1);
        DECLARE @BagStatus VARCHAR(25);
        DECLARE @CurrentHospitalId UNIQUEIDENTIFIER;
        DECLARE @ExpiresAt DATETIME2(3);

        SELECT
            @ActorRole = vaiTro,
            @SourceHospitalId = hospitalId
        FROM dbo.Users
        WHERE id = @DispatchedBy AND trangThai = 'ACTIVE';

        IF @ActorRole IS NULL OR @ActorRole NOT IN ('ADMIN', 'HOSPITAL_STAFF')
            THROW 50056, N'Tài khoản không có quyền xuất kho điều phối.', 1;

        IF @DestinationHospitalId IS NULL AND @CleanDestName IS NULL
            THROW 50052, N'Vui lòng chọn bệnh viện hoặc nhập nơi xuất đi.', 1;

        IF @DestinationHospitalId IS NOT NULL
        BEGIN
            SELECT @DestinationHospitalName = tenBenhVien
            FROM dbo.Hospitals
            WHERE id = @DestinationHospitalId AND trangThaiHopTac = 'ACTIVE';

            IF @DestinationHospitalName IS NULL
                THROW 50052, N'Bệnh viện tiếp nhận không tồn tại hoặc ngừng hợp tác.', 1;

            IF @ActorRole = 'HOSPITAL_STAFF' AND @SourceHospitalId IS NOT NULL AND @SourceHospitalId = @DestinationHospitalId
                THROW 50059, N'Không thể xuất kho sang chính bệnh viện đang đăng nhập.', 1;

            SET @CleanDestName = NULL;
            SET @DispatchStatus = 'IN_TRANSIT';
            SET @NextBagDestId = @DestinationHospitalId;
        END
        ELSE
        BEGIN
            SET @DestinationHospitalName = @CleanDestName;
            SET @DispatchStatus = 'DELIVERED';
            SET @NextBagDestId = NULL;
        END;

        SELECT
            @BagCode = maVachTuiMau,
            @BloodType = nhomMau,
            @RhFactor = rhFactor,
            @BagStatus = trangThai,
            @CurrentHospitalId = destinationHospitalId,
            @ExpiresAt = ngayHetHan
        FROM dbo.BloodBags WITH (UPDLOCK, ROWLOCK)
        WHERE id = @BagId;

        IF @BagCode IS NULL
            THROW 50053, N'Không tìm thấy túi máu cần xuất kho.', 1;

        IF @ExpiresAt <= SYSUTCDATETIME()
            THROW 50058, N'Túi máu đã hết hạn, không thể điều phối.', 1;

        IF @ActorRole = 'HOSPITAL_STAFF'
        BEGIN
            IF @SourceHospitalId IS NULL
                THROW 50059, N'Tài khoản bệnh viện chưa được gắn với bệnh viện xuất kho.', 1;

            IF @BagStatus <> 'HOSPITAL_RECEIVED' OR @CurrentHospitalId <> @SourceHospitalId
                THROW 50060, N'Túi máu không thuộc kho tiếp nhận của bệnh viện đang đăng nhập.', 1;

            SELECT @SourceHospitalName = tenBenhVien
            FROM dbo.Hospitals
            WHERE id = @SourceHospitalId AND trangThaiHopTac = 'ACTIVE';

            IF @SourceHospitalName IS NULL
                THROW 50061, N'Bệnh viện xuất kho không tồn tại hoặc ngừng hợp tác.', 1;
        END
        ELSE
        BEGIN
            IF @BagStatus <> 'IN_STOCK' OR @CurrentHospitalId IS NOT NULL
                THROW 50062, N'Tài khoản Admin chỉ được xuất túi đang ở kho trung tâm.', 1;

            SET @SourceHospitalName = N'Kho Trung tâm Hội Chữ Thập Đỏ';
        END;

        DECLARE @DispatchId UNIQUEIDENTIFIER = NEWID();
        DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();

        INSERT INTO dbo.HospitalDispatches (
            id, hospitalId, noiNhanTuiMau, emergencyRequestId, bienSoXe,
            taiXeHotline, thoiGianXuatKho, trangThaiGiao, dispatchedBy
        )
        VALUES (
            @DispatchId, @DestinationHospitalId, @CleanDestName, NULL, @BienSoXe,
            @TaiXeHotline, @NowUTC, @DispatchStatus, @DispatchedBy
        );

        IF @DispatchStatus = 'DELIVERED'
        BEGIN
            INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId, thoiGianTiepNhan, nhanVienNhanId)
            VALUES (NEWID(), @DispatchId, @BagId, @NowUTC, @DispatchedBy);
        END
        ELSE
        BEGIN
            INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId)
            VALUES (NEWID(), @DispatchId, @BagId);
        END;

        UPDATE dbo.BloodBags
        SET trangThai = 'IN_TRANSIT',
            destinationHospitalId = @NextBagDestId,
            updatedAt = @NowUTC
        WHERE id = @BagId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'dispatchId=', @DispatchId,
            N'; sourceHospitalId=', COALESCE(CONVERT(NVARCHAR(36), @SourceHospitalId), N'CENTRAL'),
            N'; destination=', COALESCE(CONVERT(NVARCHAR(36), @DestinationHospitalId), @CleanDestName),
            N'; bagCode=', @BagCode
        );
        DECLARE @AuditAction VARCHAR(60) =
            CASE WHEN @ActorRole = 'HOSPITAL_STAFF'
                THEN 'INTER_HOSPITAL_DISPATCH'
                ELSE 'DISPATCH_BLOOD_FEFO'
            END;
        EXEC dbo.usp_WriteAuditLog
            @DispatchedBy,
            @AuditAction,
            @LogDetail,
            @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            @DispatchId AS dispatchId,
            @DestinationHospitalId AS hospitalId,
            @SourceHospitalName AS tenBenhVienXuat,
            @DestinationHospitalName AS tenBenhVien,
            @BienSoXe AS bienSoXe,
            @TaiXeHotline AS taiXeHotline,
            @BagId AS bagId,
            @BagCode AS maVachTuiMau,
            @BloodType AS nhomMau,
            @RhFactor AS rhFactor;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_HospitalReceiveBloodBag: Benh vien quet QR nhan tui mau & dong vong lap
-- hospitalId lay tu Users.hospitalId, khong nhan tu client
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_HospitalReceiveBloodBag
    @BagCode VARCHAR(60),
    @ReceiverUserId UNIQUEIDENTIFIER,
    @NhietDo DECIMAL(4, 1),
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @UserHospitalId UNIQUEIDENTIFIER;
        DECLARE @TenBenhVienNhan NVARCHAR(200);
        DECLARE @UserVaiTro VARCHAR(30);

        SELECT @UserHospitalId = u.hospitalId, @TenBenhVienNhan = h.tenBenhVien, @UserVaiTro = u.vaiTro
        FROM dbo.Users u
        LEFT JOIN dbo.Hospitals h ON h.id = u.hospitalId
        WHERE u.id = @ReceiverUserId AND u.trangThai = 'ACTIVE';

        IF @UserVaiTro IS NULL
            THROW 50050, N'Tài khoản tiếp nhận không hợp lệ.', 1;

        DECLARE @BagId UNIQUEIDENTIFIER;
        DECLARE @BagStatus VARCHAR(25);
        DECLARE @DestHospitalId UNIQUEIDENTIFIER;
        DECLARE @CheckInId UNIQUEIDENTIFIER;

        SELECT
            @BagId = id,
            @BagStatus = trangThai,
            @DestHospitalId = destinationHospitalId,
            @CheckInId = checkInId
        FROM dbo.BloodBags WITH (UPDLOCK, ROWLOCK)
        WHERE maVachTuiMau = @BagCode;

        IF @BagId IS NULL
            THROW 50053, N'Không tìm thấy túi máu với mã vạch này.', 1;

        IF @BagStatus <> 'IN_TRANSIT'
            THROW 50054, N'Túi máu không ở trạng thái đang vận chuyển (IN_TRANSIT).', 1;

        -- Neu la ADMIN thi cho phep tiep nhan dai dien cho benh vien dich
        IF @UserVaiTro = 'ADMIN'
        BEGIN
            SET @UserHospitalId = @DestHospitalId;
            SELECT @TenBenhVienNhan = tenBenhVien FROM dbo.Hospitals WHERE id = @DestHospitalId;
        END;

        IF @UserHospitalId IS NULL
            THROW 50050, N'Tài khoản bệnh viện không hợp lệ.', 1;

        IF @DestHospitalId IS NULL OR @DestHospitalId <> @UserHospitalId
        BEGIN
            DECLARE @ExpectedHospital NVARCHAR(200);
            SELECT @ExpectedHospital = tenBenhVien FROM dbo.Hospitals WHERE id = @DestHospitalId;
            DECLARE @ErrMsg NVARCHAR(300) = CONCAT(
                N'Cảnh báo: Túi máu này được điều phối cho ',
                ISNULL(@ExpectedHospital, N'bệnh viện khác'),
                N'. Vui lòng kiểm tra lại với tài xế xe 115.'
            );
            THROW 50055, @ErrMsg, 1;
        END;

        DECLARE @NowUTC DATETIME2(3) = SYSUTCDATETIME();

        UPDATE dbo.BloodBags
        SET trangThai = 'HOSPITAL_RECEIVED',
            updatedAt = @NowUTC
        WHERE id = @BagId;

        DECLARE @DispatchId UNIQUEIDENTIFIER;
        SELECT TOP 1 @DispatchId = hdb.dispatchId
        FROM dbo.HospitalDispatchBags hdb WITH (UPDLOCK, ROWLOCK)
        INNER JOIN dbo.HospitalDispatches hd ON hd.id = hdb.dispatchId
        WHERE hdb.bagId = @BagId
        ORDER BY hd.thoiGianXuatKho DESC;

        UPDATE dbo.HospitalDispatchBags
        SET thoiGianTiepNhan = @NowUTC,
            nhanVienNhanId = @ReceiverUserId,
            nhietDoGhiNhan = @NhietDo
        WHERE dispatchId = @DispatchId AND bagId = @BagId;

        -- Cap nhat trang thai lenh xuat neu tat ca cac tui da nhan
        IF EXISTS (
            SELECT 1 FROM dbo.HospitalDispatchBags
            WHERE dispatchId = @DispatchId AND thoiGianTiepNhan IS NULL
        )
        BEGIN
            UPDATE dbo.HospitalDispatches
            SET trangThaiGiao = 'PARTIAL_RECEIVED', updatedAt = @NowUTC
            WHERE id = @DispatchId;
        END
        ELSE
        BEGIN
            UPDATE dbo.HospitalDispatches
            SET trangThaiGiao = 'DELIVERED', updatedAt = @NowUTC
            WHERE id = @DispatchId;

            UPDATE dbo.EmergencyRequests
            SET trangThaiXuLy = 'COMPLETED', updatedAt = @NowUTC
            WHERE id = (SELECT emergencyRequestId FROM dbo.HospitalDispatches WHERE id = @DispatchId)
              AND trangThaiXuLy = 'DISPATCHED';
        END;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'bagCode=', @BagCode,
            N'; hospitalId=', @UserHospitalId,
            N'; tempC=', @NhietDo
        );
        EXEC dbo.usp_WriteAuditLog @ReceiverUserId, 'HOSPITAL_RECEIVE_BAG', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT
            b.id AS bagId,
            b.maVachTuiMau,
            b.nhomMau,
            b.rhFactor,
            b.theTich,
            b.trangThai,
            @TenBenhVienNhan AS tenBenhVien,
            @NowUTC AS thoiGianTiepNhan,
            d.hoTen AS donorName,
            d.laNhomMauHiem,
            CASE WHEN d.laNhomMauHiem = 1 THEN NULL ELSE d.soDienThoai END AS donorPhone,
            u.email AS donorEmail
        FROM dbo.BloodBags b
        INNER JOIN dbo.DonorCheckIns c ON c.id = b.checkInId
        INNER JOIN dbo.Donors d ON d.id = c.donorId
        LEFT JOIN dbo.Users u ON u.id = d.userId
        WHERE b.id = @BagId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_RegisterDonorAccount: Dang ky tai khoan nguoi hien (ACTIVE, khong can OTP)
-- Neu CCCD da co tai khoan hoac da tung hien mau thi bao loi ro rang
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_RegisterDonorAccount
    @CCCD CHAR(12),
    @NgaySinh DATE,
    @Email NVARCHAR(255),
    @MatKhauHash VARCHAR(255),
    @HoTen NVARCHAR(150) = NULL,
    @GioiTinh NVARCHAR(10) = NULL,
    @SoDienThoai VARCHAR(15) = NULL,
    @DiaChi NVARCHAR(300) = NULL,
    @NhomMau VARCHAR(2) = NULL,
    @RhFactor CHAR(1) = NULL,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM dbo.Users WHERE email = @Email)
            THROW 50060, N'Email này đã được sử dụng. Vui lòng đăng nhập hoặc chọn Quên mật khẩu.', 1;

        DECLARE @DonorId UNIQUEIDENTIFIER;
        DECLARE @ExistingUserId UNIQUEIDENTIFIER;
        DECLARE @LaNhomMauHiem BIT;
        DECLARE @SoLanHienMau INT = 0;

        SELECT @DonorId = id, @ExistingUserId = userId, @LaNhomMauHiem = laNhomMauHiem
        FROM dbo.Donors WITH (UPDLOCK, ROWLOCK)
        WHERE cccd = @CCCD;

        IF @DonorId IS NOT NULL
        BEGIN
            SELECT @SoLanHienMau = COUNT(1) FROM dbo.DonationHistory WHERE donorId = @DonorId;

            IF @ExistingUserId IS NOT NULL
                THROW 50061, N'Số CCCD này đã có tài khoản trong hệ thống. Vui lòng đăng nhập hoặc sử dụng Quên mật khẩu.', 1;

            IF @SoLanHienMau > 0
                THROW 50068, N'Số CCCD này đã có lịch sử hiến máu trong hệ thống. Vui lòng đăng nhập hoặc liên hệ Hội Chữ Thập Đỏ.', 1;

            IF @LaNhomMauHiem = 0
            BEGIN
                UPDATE dbo.Donors
                SET hoTen = ISNULL(@HoTen, hoTen),
                    ngaySinh = ISNULL(@NgaySinh, ngaySinh),
                    gioiTinh = ISNULL(@GioiTinh, gioiTinh),
                    soDienThoai = ISNULL(@SoDienThoai, soDienThoai),
                    diaChi = ISNULL(@DiaChi, diaChi),
                    nhomMau = ISNULL(@NhomMau, nhomMau),
                    rhFactor = ISNULL(@RhFactor, rhFactor),
                    updatedAt = SYSUTCDATETIME()
                WHERE id = @DonorId;
            END;
        END
        ELSE
        BEGIN
            IF @HoTen IS NULL OR @GioiTinh IS NULL OR @SoDienThoai IS NULL OR @DiaChi IS NULL
                THROW 50067, N'Hồ sơ người hiến mới cần cung cấp đầy đủ họ tên, giới tính, số điện thoại và địa chỉ.', 1;

            SET @DonorId = NEWID();
            INSERT INTO dbo.Donors (
                id, cccd, hoTen, ngaySinh, gioiTinh, soDienThoai, diaChi,
                nhomMau, rhFactor, laNhomMauHiem, userId
            )
            VALUES (
                @DonorId, @CCCD, @HoTen, @NgaySinh, @GioiTinh, @SoDienThoai, @DiaChi,
                @NhomMau, @RhFactor, 0, NULL
            );
        END;

        DECLARE @UserId UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.Users (
            id, email, matKhauHash, vaiTro, hospitalId,
            laNguoiPheDuyet, emailDaXacThuc, trangThai
        )
        VALUES (
            @UserId, @Email, @MatKhauHash, 'REGISTERED_DONOR', NULL,
            0, 1, 'ACTIVE'
        );

        UPDATE dbo.Donors
        SET userId = @UserId,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @DonorId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'userId=', @UserId, N'; role=REGISTERED_DONOR; status=ACTIVE');
        EXEC dbo.usp_WriteAuditLog @UserId, 'DONOR_REGISTER_ACTIVE', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @UserId AS userId, @DonorId AS donorId, @Email AS email, 'ACTIVE' AS trangThai;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_ActivateDonorAccount: Xac minh OTP email -> ACTIVE va lien ket lich su cu
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_ActivateDonorAccount
    @UserId UNIQUEIDENTIFIER,
    @CCCD CHAR(12),
    @NgaySinh DATE,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @DonorId UNIQUEIDENTIFIER;
        SELECT @DonorId = id
        FROM dbo.Donors WITH (UPDLOCK, ROWLOCK)
        WHERE cccd = @CCCD AND ngaySinh = @NgaySinh AND (userId IS NULL OR userId = @UserId);

        IF @DonorId IS NULL
            THROW 50062, N'Không tìm thấy hồ sơ người hiến hợp lệ để liên kết.', 1;

        UPDATE dbo.Users
        SET emailDaXacThuc = 1,
            trangThai = 'ACTIVE',
            updatedAt = SYSUTCDATETIME()
        WHERE id = @UserId;

        UPDATE dbo.Donors
        SET userId = @UserId,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @DonorId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'userId=', @UserId, N'; donorId=', @DonorId);
        EXEC dbo.usp_WriteAuditLog @UserId, 'DONOR_ACCOUNT_ACTIVATED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @UserId AS userId, @DonorId AS donorId, 'ACTIVE' AS trangThai;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_GetDonorProfile: Truy van ho so ca nhan nguoi dung / benh vien theo userId
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_GetDonorProfile
    @UserId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        u.id AS userId,
        u.email,
        u.vaiTro,
        u.trangThai,
        u.hospitalId,
        u.laNguoiPheDuyet,
        u.emailDaXacThuc,
        u.createdAt,
        d.id AS donorId,
        d.cccd,
        d.hoTen,
        d.ngaySinh,
        d.gioiTinh,
        d.soDienThoai,
        d.diaChi,
        d.nhomMau,
        d.rhFactor,
        d.laNhomMauHiem,
        d.avatarUrl,
        h.tenBenhVien,
        h.diaChi AS diaChiBenhVien,
        h.hotlineCapCuu
    FROM dbo.Users u
    LEFT JOIN dbo.Donors d ON d.userId = u.id
    LEFT JOIN dbo.Hospitals h ON h.id = u.hospitalId
    WHERE u.id = @UserId;
END;
GO

-- ----------------------------------------------------------------------------
-- usp_UpdateDonorProfile: Nguoi hien cap nhat ho ten, lien lac va avatar
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_UpdateDonorProfile
    @UserId UNIQUEIDENTIFIER,
    @HoTen NVARCHAR(150) = NULL,
    @SoDienThoai VARCHAR(15) = NULL,
    @DiaChi NVARCHAR(300) = NULL,
    @AvatarUrl NVARCHAR(MAX) = NULL,
    @ClearAvatar BIT = 0,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @DonorId UNIQUEIDENTIFIER;
        DECLARE @LaNhomMauHiem BIT;

        SELECT @DonorId = id, @LaNhomMauHiem = laNhomMauHiem
        FROM dbo.Donors WITH (UPDLOCK, ROWLOCK)
        WHERE userId = @UserId;

        IF @DonorId IS NULL
            THROW 50064, N'Không tìm thấy hồ sơ người hiến liên kết với tài khoản này.', 1;

        DECLARE @CleanHoTen NVARCHAR(150) = NULLIF(LTRIM(RTRIM(@HoTen)), N'');

        UPDATE dbo.Donors
        SET hoTen = COALESCE(@CleanHoTen, hoTen),
            soDienThoai = CASE
                WHEN @LaNhomMauHiem = 0 THEN COALESCE(@SoDienThoai, soDienThoai)
                ELSE soDienThoai
            END,
            diaChi = CASE
                WHEN @LaNhomMauHiem = 0 THEN COALESCE(@DiaChi, diaChi)
                ELSE diaChi
            END,
            avatarUrl = CASE
                WHEN @ClearAvatar = 1 THEN NULL
                ELSE COALESCE(@AvatarUrl, avatarUrl)
            END,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @DonorId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'userId=', @UserId,
            N'; donorId=', @DonorId,
            CASE WHEN @CleanHoTen IS NOT NULL THEN CONCAT(N'; hoTen=', @CleanHoTen) ELSE N'' END
        );
        EXEC dbo.usp_WriteAuditLog @UserId, 'DONOR_PROFILE_UPDATED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @DonorId AS donorId, @LaNhomMauHiem AS laNhomMauHiem;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_UpdateUserPassword: Cap nhat mat khau moi sau khi xac thuc OTP quen mat khau
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_UpdateUserPassword
    @UserId UNIQUEIDENTIFIER,
    @MatKhauHash VARCHAR(255),
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        UPDATE dbo.Users
        SET matKhauHash = @MatKhauHash,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @UserId;

        IF @@ROWCOUNT = 0
            THROW 50064, N'Không tìm thấy tài khoản người dùng.', 1;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(N'userId=', @UserId);
        EXEC dbo.usp_WriteAuditLog @UserId, 'PASSWORD_RESET_COMPLETED', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_AdminUpdateUserStatus: Admin khoa / mo khoa tai khoan thu cong
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_AdminUpdateUserStatus
    @AdminId UNIQUEIDENTIFIER,
    @TargetUserId UNIQUEIDENTIFIER,
    @TrangThai VARCHAR(20),
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (
            SELECT 1 FROM dbo.Users
            WHERE id = @AdminId AND vaiTro = 'ADMIN' AND trangThai = 'ACTIVE'
        )
            THROW 50066, N'Tài khoản quản trị không hợp lệ.', 1;

        IF @AdminId = @TargetUserId AND @TrangThai = 'LOCKED'
            THROW 50065, N'Không thể tự khóa tài khoản quản trị đang đăng nhập.', 1;

        UPDATE dbo.Users
        SET trangThai = @TrangThai,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @TargetUserId;

        IF @@ROWCOUNT = 0
            THROW 50064, N'Không tìm thấy tài khoản người dùng.', 1;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'targetUserId=', @TargetUserId,
            N'; newStatus=', @TrangThai
        );
        EXEC dbo.usp_WriteAuditLog @AdminId, 'ADMIN_UPDATE_USER_STATUS', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT id, email, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai
        FROM dbo.Users
        WHERE id = @TargetUserId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_AdminCreateUser: Admin tao tai khoan nguoi dung truc tiep
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_AdminCreateUser
    @AdminId UNIQUEIDENTIFIER,
    @Email NVARCHAR(255),
    @MatKhauHash VARCHAR(255),
    @VaiTro VARCHAR(30),
    @HospitalId UNIQUEIDENTIFIER = NULL,
    @LaNguoiPheDuyet BIT = 0,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (
            SELECT 1 FROM dbo.Users
            WHERE id = @AdminId AND vaiTro = 'ADMIN' AND trangThai = 'ACTIVE'
        )
            THROW 50066, N'Tài khoản quản trị không hợp lệ.', 1;

        IF EXISTS (SELECT 1 FROM dbo.Users WHERE email = @Email)
            THROW 50060, N'Email đã được sử dụng.', 1;

        IF @VaiTro = 'HOSPITAL_STAFF' AND @HospitalId IS NULL
            THROW 50068, N'Tài khoản nhân viên bệnh viện phải được gán vào một bệnh viện cụ thể.', 1;

        IF @HospitalId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = @HospitalId)
            THROW 50069, N'Bệnh viện không tồn tại trong hệ thống.', 1;

        SET @LaNguoiPheDuyet = CASE WHEN @VaiTro = 'ADMIN' THEN @LaNguoiPheDuyet ELSE 0 END;

        DECLARE @NewUserId UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.Users (
            id, email, matKhauHash, vaiTro, hospitalId,
            laNguoiPheDuyet, emailDaXacThuc, trangThai
        )
        VALUES (
            @NewUserId, @Email, @MatKhauHash, @VaiTro, @HospitalId,
            @LaNguoiPheDuyet, 1, 'ACTIVE'
        );

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'createdUserId=', @NewUserId,
            N'; email=', @Email,
            N'; vaiTro=', @VaiTro,
            N'; hospitalId=', ISNULL(CONVERT(VARCHAR(36), @HospitalId), 'NULL')
        );
        EXEC dbo.usp_WriteAuditLog @AdminId, 'ADMIN_CREATE_USER', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT id, email, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai, createdAt, updatedAt
        FROM dbo.Users
        WHERE id = @NewUserId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_AdminUpdateUserRole: Admin cap nhat vai tro, benh vien va quyen phe duyet
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_AdminUpdateUserRole
    @AdminId UNIQUEIDENTIFIER,
    @TargetUserId UNIQUEIDENTIFIER,
    @VaiTro VARCHAR(30),
    @HospitalId UNIQUEIDENTIFIER = NULL,
    @LaNguoiPheDuyet BIT = 0,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (
            SELECT 1 FROM dbo.Users
            WHERE id = @AdminId AND vaiTro = 'ADMIN' AND trangThai = 'ACTIVE'
        )
            THROW 50066, N'Tài khoản quản trị không hợp lệ.', 1;

        IF @AdminId = @TargetUserId AND @VaiTro <> 'ADMIN'
            THROW 50065, N'Không thể tự hạ vai trò quản trị của tài khoản đang đăng nhập.', 1;

        IF @VaiTro = 'HOSPITAL_STAFF' AND @HospitalId IS NULL
            THROW 50068, N'Tài khoản nhân viên bệnh viện phải được gán vào một bệnh viện cụ thể.', 1;

        IF @HospitalId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = @HospitalId)
            THROW 50069, N'Bệnh viện không tồn tại trong hệ thống.', 1;

        SET @LaNguoiPheDuyet = CASE WHEN @VaiTro = 'ADMIN' THEN @LaNguoiPheDuyet ELSE 0 END;

        UPDATE dbo.Users
        SET vaiTro = @VaiTro,
            hospitalId = CASE WHEN @VaiTro = 'HOSPITAL_STAFF' THEN @HospitalId ELSE NULL END,
            laNguoiPheDuyet = @LaNguoiPheDuyet,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @TargetUserId;

        IF @@ROWCOUNT = 0
            THROW 50064, N'Không tìm thấy tài khoản người dùng.', 1;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'targetUserId=', @TargetUserId,
            N'; newRole=', @VaiTro,
            N'; hospitalId=', ISNULL(CONVERT(VARCHAR(36), @HospitalId), 'NULL'),
            N'; isApprover=', @LaNguoiPheDuyet
        );
        EXEC dbo.usp_WriteAuditLog @AdminId, 'ADMIN_UPDATE_USER_ROLE', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT id, email, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai, createdAt, updatedAt
        FROM dbo.Users
        WHERE id = @TargetUserId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_DispatchMultipleBloodBagsFEFO: Xuat kho FEFO nhieu nhom mau trong 1 chuyen
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_DispatchMultipleBloodBagsFEFO
    @HospitalId UNIQUEIDENTIFIER,
    @ItemsJson NVARCHAR(MAX),
    @BienSoXe NVARCHAR(20),
    @TaiXeHotline VARCHAR(15),
    @EmergencyRequestId UNIQUEIDENTIFIER = NULL,
    @DispatchedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = @HospitalId AND trangThaiHopTac = 'ACTIVE')
            THROW 50052, N'Bệnh viện tiếp nhận không tồn tại hoặc ngừng hợp tác.', 1;

        IF @HospitalId NOT IN (
            '11111111-1111-1111-1111-111111111101',
            '11111111-1111-1111-1111-111111111102'
        )
            THROW 50057, N'Chỉ hỗ trợ điều phối giữa Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.', 1;

        DECLARE @Requests TABLE (
            RowNum INT IDENTITY(1, 1),
            BloodType VARCHAR(2),
            RhFactor CHAR(1),
            UnitsNeeded INT
        );

        INSERT INTO @Requests (BloodType, RhFactor, UnitsNeeded)
        SELECT bloodType, rhFactor, SUM(unitsNeeded)
        FROM OPENJSON(@ItemsJson) WITH (
            bloodType VARCHAR(2) '$.bloodType',
            rhFactor CHAR(1) '$.rhFactor',
            unitsNeeded INT '$.unitsNeeded'
        )
        WHERE unitsNeeded > 0
        GROUP BY bloodType, rhFactor;

        IF NOT EXISTS (SELECT 1 FROM @Requests)
            THROW 50001, N'Danh sách mục máu chuyển đi không hợp lệ.', 1;

        DECLARE @DispatchId UNIQUEIDENTIFIER = NEWID();
        DECLARE @SelectedBags TABLE (
            BagId UNIQUEIDENTIFIER,
            MaVachTuiMau VARCHAR(60),
            NhomMau VARCHAR(2),
            RhFactor CHAR(1),
            TheTich INT,
            NgayHetHan DATETIME2(3)
        );

        DECLARE @Idx INT = 1;
        DECLARE @MaxIdx INT = (SELECT MAX(RowNum) FROM @Requests);
        DECLARE @ReqBlood VARCHAR(2);
        DECLARE @ReqRh CHAR(1);
        DECLARE @ReqUnits INT;

        WHILE @Idx <= @MaxIdx
        BEGIN
            SELECT @ReqBlood = BloodType, @ReqRh = RhFactor, @ReqUnits = UnitsNeeded
            FROM @Requests
            WHERE RowNum = @Idx;

            INSERT INTO @SelectedBags (BagId, MaVachTuiMau, NhomMau, RhFactor, TheTich, NgayHetHan)
            SELECT TOP (@ReqUnits) b.id, b.maVachTuiMau, b.nhomMau, b.rhFactor, b.theTich, b.ngayHetHan
            FROM dbo.BloodBags b WITH (UPDLOCK, ROWLOCK, READPAST)
            WHERE b.nhomMau = @ReqBlood
              AND b.rhFactor = @ReqRh
              AND b.trangThai = 'IN_STOCK'
              AND b.ngayHetHan > SYSUTCDATETIME()
              AND NOT EXISTS (SELECT 1 FROM @SelectedBags s WHERE s.BagId = b.id)
            ORDER BY b.ngayHetHan ASC;

            IF (SELECT COUNT(*) FROM @SelectedBags WHERE NhomMau = @ReqBlood AND RhFactor = @ReqRh) < @ReqUnits
                THROW 50001, N'Không đủ lượng máu tồn kho đạt chuẩn theo yêu cầu!', 1;

            SET @Idx = @Idx + 1;
        END;

        INSERT INTO dbo.HospitalDispatches (
            id, hospitalId, emergencyRequestId, bienSoXe,
            taiXeHotline, thoiGianXuatKho, trangThaiGiao, dispatchedBy
        )
        VALUES (
            @DispatchId, @HospitalId, @EmergencyRequestId, @BienSoXe,
            @TaiXeHotline, SYSUTCDATETIME(), 'IN_TRANSIT', @DispatchedBy
        );

        INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId)
        SELECT NEWID(), @DispatchId, BagId FROM @SelectedBags;

        UPDATE dbo.BloodBags
        SET trangThai = 'IN_TRANSIT',
            destinationHospitalId = @HospitalId,
            updatedAt = SYSUTCDATETIME()
        WHERE id IN (SELECT BagId FROM @SelectedBags);

        IF @EmergencyRequestId IS NOT NULL
        BEGIN
            UPDATE dbo.EmergencyRequests
            SET trangThaiXuLy = 'DISPATCHED',
                thoiGianXacNhan = COALESCE(thoiGianXacNhan, SYSUTCDATETIME()),
                nguoiXacNhanId = COALESCE(nguoiXacNhanId, @DispatchedBy),
                phanHoiKhoMau = COALESCE(phanHoiKhoMau, 'CON_MAU'),
                thoiGianPhanHoi = COALESCE(thoiGianPhanHoi, SYSUTCDATETIME()),
                nguoiPhanHoiId = COALESCE(nguoiPhanHoiId, @DispatchedBy),
                updatedAt = SYSUTCDATETIME()
            WHERE id = @EmergencyRequestId;
        END;

        DECLARE @SummaryText NVARCHAR(250) = (
            SELECT STRING_AGG(CONCAT(BloodType, RhFactor, 'x', UnitsNeeded), ', ')
            FROM @Requests
        );
        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'dispatchId=', @DispatchId,
            N'; hospitalId=', @HospitalId,
            N'; items=', @SummaryText
        );
        EXEC dbo.usp_WriteAuditLog @DispatchedBy, 'DISPATCH_BLOOD_FEFO', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @DispatchId AS dispatchId, @HospitalId AS hospitalId, @BienSoXe AS bienSoXe, @TaiXeHotline AS taiXeHotline;
        SELECT BagId AS bagId, MaVachTuiMau AS maVachTuiMau, NhomMau AS nhomMau, RhFactor AS rhFactor, TheTich AS theTich, NgayHetHan AS ngayHetHan
        FROM @SelectedBags;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_UpdateBloodDispatch: Sua thong tin chuyen hoac doi danh sach tui (chi khi IN_TRANSIT)
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_UpdateBloodDispatch
    @DispatchId UNIQUEIDENTIFIER,
    @HospitalId UNIQUEIDENTIFIER,
    @BienSoXe NVARCHAR(20),
    @TaiXeHotline VARCHAR(15),
    @ItemsJson NVARCHAR(MAX) = NULL,
    @UpdatedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @CurrentHospitalId UNIQUEIDENTIFIER;
        DECLARE @CurrentStatus VARCHAR(20);

        SELECT @CurrentHospitalId = hospitalId, @CurrentStatus = trangThaiGiao
        FROM dbo.HospitalDispatches WITH (UPDLOCK, ROWLOCK)
        WHERE id = @DispatchId;

        IF @CurrentHospitalId IS NULL
            THROW 50071, N'Không tìm thấy chuyến điều phối.', 1;

        IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = @HospitalId AND trangThaiHopTac = 'ACTIVE')
            THROW 50052, N'Bệnh viện tiếp nhận không tồn tại hoặc ngừng hợp tác.', 1;

        IF @HospitalId NOT IN (
            '11111111-1111-1111-1111-111111111101',
            '11111111-1111-1111-1111-111111111102'
        )
            THROW 50057, N'Chỉ hỗ trợ điều phối giữa Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất.', 1;

        DECLARE @HasReceived BIT = CASE
            WHEN @CurrentStatus IN ('DELIVERED', 'PARTIAL_RECEIVED')
              OR EXISTS (
                SELECT 1
                FROM dbo.HospitalDispatchBags hdb
                INNER JOIN dbo.BloodBags b ON b.id = hdb.bagId
                WHERE hdb.dispatchId = @DispatchId
                  AND (hdb.thoiGianTiepNhan IS NOT NULL OR b.trangThai = 'HOSPITAL_RECEIVED')
              )
            THEN 1 ELSE 0
        END;

        DECLARE @AffectedBags TABLE (
            BagId UNIQUEIDENTIFIER,
            MaVachTuiMau VARCHAR(60),
            NhomMau VARCHAR(2),
            RhFactor CHAR(1)
        );

        INSERT INTO @AffectedBags (BagId, MaVachTuiMau, NhomMau, RhFactor)
        SELECT b.id, b.maVachTuiMau, b.nhomMau, b.rhFactor
        FROM dbo.HospitalDispatchBags hdb
        INNER JOIN dbo.BloodBags b WITH (UPDLOCK, ROWLOCK) ON b.id = hdb.bagId
        WHERE hdb.dispatchId = @DispatchId;

        IF @ItemsJson IS NOT NULL
        BEGIN
            IF @HasReceived = 1
                THROW 50072, N'Không thể sửa danh sách túi máu vì chuyến đã có túi được bệnh viện tiếp nhận.', 1;

            -- Hoan tra tui cu ve lai kho IN_STOCK
            UPDATE dbo.BloodBags
            SET trangThai = 'IN_STOCK',
                destinationHospitalId = NULL,
                updatedAt = SYSUTCDATETIME()
            WHERE id IN (SELECT BagId FROM @AffectedBags);

            DELETE FROM dbo.HospitalDispatchBags
            WHERE dispatchId = @DispatchId;

            DECLARE @Requests TABLE (
                RowNum INT IDENTITY(1, 1),
                BloodType VARCHAR(2),
                RhFactor CHAR(1),
                UnitsNeeded INT
            );

            INSERT INTO @Requests (BloodType, RhFactor, UnitsNeeded)
            SELECT bloodType, rhFactor, SUM(unitsNeeded)
            FROM OPENJSON(@ItemsJson) WITH (
                bloodType VARCHAR(2) '$.bloodType',
                rhFactor CHAR(1) '$.rhFactor',
                unitsNeeded INT '$.unitsNeeded'
            )
            WHERE unitsNeeded > 0
            GROUP BY bloodType, rhFactor;

            IF NOT EXISTS (SELECT 1 FROM @Requests)
                THROW 50001, N'Danh sách mục máu chuyển đi không hợp lệ.', 1;

            DECLARE @NewBags TABLE (
                BagId UNIQUEIDENTIFIER,
                MaVachTuiMau VARCHAR(60),
                NhomMau VARCHAR(2),
                RhFactor CHAR(1)
            );

            DECLARE @Idx INT = 1;
            DECLARE @MaxIdx INT = (SELECT MAX(RowNum) FROM @Requests);
            DECLARE @ReqBlood VARCHAR(2);
            DECLARE @ReqRh CHAR(1);
            DECLARE @ReqUnits INT;

            WHILE @Idx <= @MaxIdx
            BEGIN
                SELECT @ReqBlood = BloodType, @ReqRh = RhFactor, @ReqUnits = UnitsNeeded
                FROM @Requests
                WHERE RowNum = @Idx;

                INSERT INTO @NewBags (BagId, MaVachTuiMau, NhomMau, RhFactor)
                SELECT TOP (@ReqUnits) b.id, b.maVachTuiMau, b.nhomMau, b.rhFactor
                FROM dbo.BloodBags b WITH (UPDLOCK, ROWLOCK, READPAST)
                WHERE b.nhomMau = @ReqBlood
                  AND b.rhFactor = @ReqRh
                  AND b.trangThai = 'IN_STOCK'
                  AND b.ngayHetHan > SYSUTCDATETIME()
                  AND NOT EXISTS (SELECT 1 FROM @NewBags s WHERE s.BagId = b.id)
                ORDER BY b.ngayHetHan ASC;

                IF (SELECT COUNT(*) FROM @NewBags WHERE NhomMau = @ReqBlood AND RhFactor = @ReqRh) < @ReqUnits
                    THROW 50001, N'Không đủ lượng máu tồn kho đạt chuẩn theo yêu cầu!', 1;

                SET @Idx = @Idx + 1;
            END;

            INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId)
            SELECT NEWID(), @DispatchId, BagId FROM @NewBags;

            UPDATE dbo.BloodBags
            SET trangThai = 'IN_TRANSIT',
                destinationHospitalId = @HospitalId,
                updatedAt = SYSUTCDATETIME()
            WHERE id IN (SELECT BagId FROM @NewBags);

            INSERT INTO @AffectedBags (BagId, MaVachTuiMau, NhomMau, RhFactor)
            SELECT BagId, MaVachTuiMau, NhomMau, RhFactor FROM @NewBags;
        END
        ELSE
        BEGIN
            IF @HasReceived = 1 AND @HospitalId <> @CurrentHospitalId
                THROW 50072, N'Không thể đổi bệnh viện đích vì chuyến đã có túi được bệnh viện tiếp nhận.', 1;

            UPDATE dbo.BloodBags
            SET destinationHospitalId = @HospitalId,
                updatedAt = SYSUTCDATETIME()
            WHERE id IN (SELECT BagId FROM @AffectedBags)
              AND trangThai = 'IN_TRANSIT';
        END;

        UPDATE dbo.HospitalDispatches
        SET hospitalId = @HospitalId,
            bienSoXe = @BienSoXe,
            taiXeHotline = @TaiXeHotline,
            updatedAt = SYSUTCDATETIME()
        WHERE id = @DispatchId;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'dispatchId=', @DispatchId,
            N'; hospitalId=', @HospitalId,
            N'; bienSoXe=', @BienSoXe
        );
        EXEC dbo.usp_WriteAuditLog @UpdatedBy, 'UPDATE_DISPATCH', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @DispatchId AS dispatchId, @HospitalId AS hospitalId, @BienSoXe AS bienSoXe, @TaiXeHotline AS taiXeHotline;
        SELECT DISTINCT NhomMau AS nhomMau, RhFactor AS rhFactor FROM @AffectedBags;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO

-- ----------------------------------------------------------------------------
-- usp_DeleteBloodDispatch: Xoa/Thu hoi chuyen dang IN_TRANSIT va tra tui ve kho IN_STOCK
-- ----------------------------------------------------------------------------
CREATE OR ALTER PROCEDURE dbo.usp_DeleteBloodDispatch
    @DispatchId UNIQUEIDENTIFIER,
    @DeletedBy UNIQUEIDENTIFIER,
    @DiaChiIP VARCHAR(45) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @HospitalId UNIQUEIDENTIFIER;
        DECLARE @EmergencyRequestId UNIQUEIDENTIFIER;
        DECLARE @CurrentStatus VARCHAR(20);

        SELECT @HospitalId = hospitalId, @EmergencyRequestId = emergencyRequestId, @CurrentStatus = trangThaiGiao
        FROM dbo.HospitalDispatches WITH (UPDLOCK, ROWLOCK)
        WHERE id = @DispatchId;

        IF @HospitalId IS NULL
            THROW 50071, N'Không tìm thấy chuyến điều phối.', 1;

        IF @CurrentStatus IN ('DELIVERED', 'PARTIAL_RECEIVED')
            OR EXISTS (
                SELECT 1
                FROM dbo.HospitalDispatchBags hdb
                INNER JOIN dbo.BloodBags b ON b.id = hdb.bagId
                WHERE hdb.dispatchId = @DispatchId
                  AND (hdb.thoiGianTiepNhan IS NOT NULL OR b.trangThai = 'HOSPITAL_RECEIVED')
            )
            THROW 50072, N'Không thể xóa chuyến đã có túi máu được bệnh viện tiếp nhận.', 1;

        DECLARE @ReleasedBags TABLE (
            BagId UNIQUEIDENTIFIER,
            MaVachTuiMau VARCHAR(60),
            NhomMau VARCHAR(2),
            RhFactor CHAR(1)
        );

        INSERT INTO @ReleasedBags (BagId, MaVachTuiMau, NhomMau, RhFactor)
        SELECT b.id, b.maVachTuiMau, b.nhomMau, b.rhFactor
        FROM dbo.HospitalDispatchBags hdb
        INNER JOIN dbo.BloodBags b WITH (UPDLOCK, ROWLOCK) ON b.id = hdb.bagId
        WHERE hdb.dispatchId = @DispatchId;

        UPDATE dbo.BloodBags
        SET trangThai = 'IN_STOCK',
            destinationHospitalId = NULL,
            updatedAt = SYSUTCDATETIME()
        WHERE id IN (SELECT BagId FROM @ReleasedBags);

        DELETE FROM dbo.HospitalDispatchBags
        WHERE dispatchId = @DispatchId;

        DELETE FROM dbo.HospitalDispatches
        WHERE id = @DispatchId;

        IF @EmergencyRequestId IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM dbo.HospitalDispatches WHERE emergencyRequestId = @EmergencyRequestId)
        BEGIN
            UPDATE dbo.EmergencyRequests
            SET trangThaiXuLy = 'ACKNOWLEDGED',
                updatedAt = SYSUTCDATETIME()
            WHERE id = @EmergencyRequestId
              AND trangThaiXuLy = 'DISPATCHED';
        END;

        DECLARE @LogDetail NVARCHAR(500) = CONCAT(
            N'dispatchId=', @DispatchId,
            N'; releasedBags=', (SELECT COUNT(*) FROM @ReleasedBags)
        );
        EXEC dbo.usp_WriteAuditLog @DeletedBy, 'DELETE_DISPATCH', @LogDetail, @DiaChiIP;

        COMMIT TRANSACTION;

        SELECT @DispatchId AS dispatchId, @HospitalId AS hospitalId;
        SELECT BagId AS bagId, MaVachTuiMau AS maVachTuiMau, NhomMau AS nhomMau, RhFactor AS rhFactor
        FROM @ReleasedBags;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;
GO
