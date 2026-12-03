-- ============================================================================
-- SMARTBLOOD - DU LIEU MAU MOI TRUONG PHAT TRIEN (DEV SEED)
-- Mat khau mac dinh cho cac tai khoan dev: SmartBlood@2026
-- Luu y: Khong chay file nay tren production.
-- ============================================================================

USE HienMauDB;
GO

SET NOCOUNT ON;

-- 1. Benh vien doi tac tai Dong Nai
IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111101')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111101', N'Bệnh viện Đa khoa Đồng Nai', N'Số 2 Đồng Khởi, P. Tam Hòa, TP. Biên Hòa', '02513890115', 10.957410, 106.842680, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111102')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111102', N'Bệnh viện Đa khoa Thống Nhất', N'234 QL1A, P. Tân Biên, TP. Biên Hòa', '02513883115', 10.968200, 106.890120, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111103')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111103', N'Bệnh viện Nhi đồng Đồng Nai', N'Khu phố 5, P. Tân Hiệp, TP. Biên Hòa', '02513891483', 10.963400, 106.861200, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111104')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111104', N'Bệnh viện Đa khoa KV Long Khánh', N'Đường 21/4, P. Suối Tre, TP. Long Khánh', '02513877236', 10.931200, 107.234100, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111105')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111105', N'Bệnh viện Quốc tế Hoàn Mỹ Đồng Nai', N'1048A Phạm Văn Thuận, P. Tân Mai, TP. Biên Hòa', '02513955955', 10.948500, 106.837800, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111106')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111106', N'Bệnh viện Đa khoa KV Định Quán', N'Ấp Hiệp Lực, TT. Định Quán, Huyện Định Quán', '02513851247', 11.198300, 107.362100, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Hospitals WHERE id = '11111111-1111-1111-1111-111111111107')
    INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
    VALUES ('11111111-1111-1111-1111-111111111107', N'Trung tâm Y tế TP. Biên Hòa', N'Số 48 Hà Huy Giáp, P. Trung Dũng, TP. Biên Hòa', '02513822516', 10.952100, 106.821400, 'ACTIVE');
GO

-- 2. Tai khoan mau (matKhauHash bcrypt 10 rounds cho 'SmartBlood@2026')
DECLARE @DefaultHash VARCHAR(255) = '$2b$10$zeFCA6JX/ExL8OK7sx0FkOeIbQG2QcdXuxwOi6OI9E5JcIN2msjly';

-- 2.1 Quản trị viên (ADMIN)
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'admin@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222201', N'admin@redcross-bienhoa.vn', @DefaultHash, 'ADMIN', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'director@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222202', N'director@redcross-bienhoa.vn', @DefaultHash, 'ADMIN', NULL, 1, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'it.admin@smartblood.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222206', N'it.admin@smartblood.vn', @DefaultHash, 'ADMIN', NULL, 0, 1, 'ACTIVE');

-- 2.2 Nhân viên Hội Chữ thập đỏ (RED_CROSS_STAFF)
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'staff@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222203', N'staff@redcross-bienhoa.vn', @DefaultHash, 'RED_CROSS_STAFF', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'dieuphoi@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222207', N'dieuphoi@redcross-bienhoa.vn', @DefaultHash, 'RED_CROSS_STAFF', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'laymau.tam@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222208', N'laymau.tam@redcross-bienhoa.vn', @DefaultHash, 'RED_CROSS_STAFF', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'xetnghiem.khoa@redcross-bienhoa.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222209', N'xetnghiem.khoa@redcross-bienhoa.vn', @DefaultHash, 'RED_CROSS_STAFF', NULL, 0, 1, 'ACTIVE');

-- 2.3 Nhân viên Bệnh viện (HOSPITAL_STAFF)
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'doctor@bvdongnai.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222204', N'doctor@bvdongnai.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111101', 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'capcuu.dongnai@bvdongnai.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222210', N'capcuu.dongnai@bvdongnai.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111101', 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'doctor@bvthongnhat.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222205', N'doctor@bvthongnhat.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111102', 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'doctor@bvnhidongdn.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222211', N'doctor@bvnhidongdn.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111103', 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'doctor@bvlongkhanh.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222212', N'doctor@bvlongkhanh.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111104', 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'doctor@hoanmydongnai.vn')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222213', N'doctor@hoanmydongnai.vn', @DefaultHash, 'HOSPITAL_STAFF', '11111111-1111-1111-1111-111111111105', 0, 1, 'ACTIVE');

-- 2.4 Người hiến máu (REGISTERED_DONOR)
IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'donor.nguyenvana@gmail.com')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222214', N'donor.nguyenvana@gmail.com', @DefaultHash, 'REGISTERED_DONOR', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'donor.lethib@gmail.com')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222215', N'donor.lethib@gmail.com', @DefaultHash, 'REGISTERED_DONOR', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'donor.phamvanc@gmail.com')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222216', N'donor.phamvanc@gmail.com', @DefaultHash, 'REGISTERED_DONOR', NULL, 0, 1, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE email = N'donor.locked@gmail.com')
    INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
    VALUES ('22222222-2222-2222-2222-222222222217', N'donor.locked@gmail.com', @DefaultHash, 'REGISTERED_DONOR', NULL, 0, 1, 'LOCKED');
GO

-- 3. Chi tiết Chiến dịch hiến máu (DonationEvents)
IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333301')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333301', 'SK-BH-202611-01', N'Chiến dịch Giọt Hồng Nghĩa Tình - TP. Biên Hòa', N'Trung tâm Hội Chữ Thập Đỏ Tỉnh Đồng Nai', N'Số 03 Hoàng Minh Châu, P. Hòa Bình, TP. Biên Hòa', '2026-11-20', '07:00:00', '11:30:00', 150, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333302')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333302', 'SK-DN-202611-02', N'Ngày Hội Hiến Máu Nhân Đạo - ĐH Đồng Nai', N'Hội trường A, Trường Đại học Đồng Nai', N'Số 04 Lê Quý Đôn, P. Tân Hiệp, TP. Biên Hòa', '2026-11-22', '07:30:00', '12:00:00', 200, 'ACTIVE');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333303')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333303', 'SK-LK-202612-01', N'Chủ Nhật Đỏ - TP. Long Khánh', N'Nhà Thiếu nhi TP. Long Khánh', N'Đường CMT8, P. Xuân An, TP. Long Khánh', '2026-12-06', '07:00:00', '11:00:00', 120, 'UPCOMING');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333304')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333304', 'SK-NT-202612-02', N'Hiến Máu Doanh Nghiệp KCN Nhơn Trạch', N'Trung tâm Văn hóa Thể thao KCN Nhơn Trạch', N'KCN Nhơn Trạch 2, Huyện Nhơn Trạch', '2026-12-15', '08:00:00', '14:00:00', 250, 'UPCOMING');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333305')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333305', 'SK-TB-202610-01', N'Hiến Máu Cứu Người - Huyện Trảng Bom', N'UBND Huyện Trảng Bom', N'Thị trấn Trảng Bom, Huyện Trảng Bom', '2026-10-15', '07:00:00', '11:30:00', 100, 'COMPLETED');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333306')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333306', 'SK-DQ-202609-01', N'Giọt Máu Tri Ân - Huyện Định Quán', N'Trung tâm Y tế Huyện Định Quán', N'TT. Định Quán, Huyện Định Quán', '2026-09-20', '07:00:00', '11:30:00', 120, 'COMPLETED');

IF NOT EXISTS (SELECT 1 FROM dbo.DonationEvents WHERE id = '33333333-3333-3333-3333-333333333307')
    INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
    VALUES ('33333333-3333-3333-3333-333333333307', 'SK-LT-202610-02', N'Nghĩa Tình Long Thành - Đợt 2', N'Hội trường Khối Vận Huyện Long Thành', N'Thị trấn Long Thành, Huyện Long Thành', '2026-10-28', '07:00:00', '11:30:00', 110, 'COMPLETED');
GO

-- 4. Thông báo khẩn cấp bệnh viện (EmergencyRequests)
IF NOT EXISTS (SELECT 1 FROM dbo.EmergencyRequests WHERE maBenhAn = 'BA-CC-2026-001')
    INSERT INTO dbo.EmergencyRequests (hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan, rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy)
    VALUES ('11111111-1111-1111-1111-111111111101', '22222222-2222-2222-2222-222222222204', 'BA-CC-2026-001', 'O', '-', 3, 'NGUY_CAP', 'ACKNOWLEDGED');

IF NOT EXISTS (SELECT 1 FROM dbo.EmergencyRequests WHERE maBenhAn = 'BA-ND-2026-002')
    INSERT INTO dbo.EmergencyRequests (hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan, rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy)
    VALUES ('11111111-1111-1111-1111-111111111103', '22222222-2222-2222-2222-222222222204', 'BA-ND-2026-002', 'A', '+', 2, 'NGUY_CAP', 'PENDING');

IF NOT EXISTS (SELECT 1 FROM dbo.EmergencyRequests WHERE maBenhAn = 'BA-TN-2026-003')
    INSERT INTO dbo.EmergencyRequests (hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan, rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy)
    VALUES ('11111111-1111-1111-1111-111111111102', '22222222-2222-2222-2222-222222222204', 'BA-TN-2026-003', 'B', '+', 4, 'RAT_KHAN', 'DISPATCHED');

IF NOT EXISTS (SELECT 1 FROM dbo.EmergencyRequests WHERE maBenhAn = 'BA-LK-2026-004')
    INSERT INTO dbo.EmergencyRequests (hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan, rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy)
    VALUES ('11111111-1111-1111-1111-111111111104', '22222222-2222-2222-2222-222222222204', 'BA-LK-2026-004', 'AB', '-', 2, 'NGUY_CAP', 'PENDING');
GO

-- 5. Điều phối xe cấp cứu (HospitalDispatches)
IF NOT EXISTS (SELECT 1 FROM dbo.HospitalDispatches WHERE id = '55555555-5555-5555-5555-555555555501')
    INSERT INTO dbo.HospitalDispatches (id, hospitalId, dispatchedBy, bienSoXe, taiXeHotline, trangThaiGiao)
    VALUES ('55555555-5555-5555-5555-555555555501', '11111111-1111-1111-1111-111111111102', '22222222-2222-2222-2222-222222222203', '60B-115.01', '0909123456', 'IN_TRANSIT');

IF NOT EXISTS (SELECT 1 FROM dbo.HospitalDispatches WHERE id = '55555555-5555-5555-5555-555555555502')
    INSERT INTO dbo.HospitalDispatches (id, hospitalId, dispatchedBy, bienSoXe, taiXeHotline, trangThaiGiao)
    VALUES ('55555555-5555-5555-5555-555555555502', '11111111-1111-1111-1111-111111111103', '22222222-2222-2222-2222-222222222203', '60A-882.15', '0918765432', 'IN_TRANSIT');
GO
