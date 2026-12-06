const crypto = require('crypto');
const sql = require('D:/Duan final/Smart-Blood/backend/node_modules/mssql');

// Vault AES-256-GCM key matching backend .env
const VAULT_KEY_V1 = Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');

function encryptField(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_KEY_V1, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return { ciphertext, iv, authTag };
}

async function cleanAndSeedMaster() {
  const pool = await sql.connect({
    server: '127.0.0.1',
    port: 1433,
    database: 'HienMauDB',
    user: 'sa',
    password: 'Admin@123',
    options: { encrypt: false, trustServerCertificate: true },
  });

  console.log('Connected to SQL Server HienMauDB successfully.');

  // =========================================================================
  // STEP 0: CLEAN UP ALL EXISTING / TEST DATA
  // =========================================================================
  console.log('\n--- BẮT ĐẦU DỌN DẸP DỮ LIỆU RÁC VÀ BẢN GHI TEST ---');
  await pool.request().query(`
    SET NOCOUNT ON;
    SET QUOTED_IDENTIFIER ON;
    SET ANSI_NULLS ON;

    DELETE FROM dbo.HospitalDispatchBags;
    DELETE FROM dbo.HospitalDispatches;
    DELETE FROM dbo.EmergencyRequests;
    DELETE FROM dbo.DonationHistory;
    DELETE FROM dbo.BloodBags;
    DELETE FROM dbo.ScreeningTests;
    DELETE FROM dbo.ClinicalExams;
    DELETE FROM dbo.DonorCheckIns;
    DELETE FROM dbo.VaultUnlockRequests;
    DELETE FROM dbo.RareBloodVault;
    DELETE FROM dbo.Donors;
    DELETE FROM dbo.Users;
    DELETE FROM dbo.DonationEvents;
    DELETE FROM dbo.Hospitals;
    DELETE FROM dbo.AuditLogs;
  `);
  console.log('Đã dọn sạch 100% dữ liệu cũ / test rác.');

  const defaultHash = '$2b$10$zeFCA6JX/ExL8OK7sx0FkOeIbQG2QcdXuxwOi6OI9E5JcIN2msjly'; // SmartBlood@2026

  // =========================================================================
  // STEP 1: HOSPITALS (7 bệnh viện đối tác tại Đồng Nai)
  // =========================================================================
  const hospitals = [
    { id: '11111111-1111-1111-1111-111111111101', ten: 'Bệnh viện Đa khoa Đồng Nai', dc: 'Số 2 Đồng Khởi, P. Tam Hòa, TP. Biên Hòa', hl: '02513890115', lat: 10.957410, lng: 106.842680 },
    { id: '11111111-1111-1111-1111-111111111102', ten: 'Bệnh viện Đa khoa Thống Nhất', dc: '234 QL1A, P. Tân Biên, TP. Biên Hòa', hl: '02513883115', lat: 10.968200, lng: 106.890120 },
    { id: '11111111-1111-1111-1111-111111111103', ten: 'Bệnh viện Nhi đồng Đồng Nai', dc: 'Khu phố 5, P. Tân Hiệp, TP. Biên Hòa', hl: '02513891483', lat: 10.963400, lng: 106.861200 },
    { id: '11111111-1111-1111-1111-111111111104', ten: 'Bệnh viện Đa khoa KV Long Khánh', dc: 'Đường 21/4, P. Suối Tre, TP. Long Khánh', hl: '02513877236', lat: 10.931200, lng: 107.234100 },
    { id: '11111111-1111-1111-1111-111111111105', ten: 'Bệnh viện Quốc tế Hoàn Mỹ Đồng Nai', dc: '1048A Phạm Văn Thuận, P. Tân Mai, TP. Biên Hòa', hl: '02513955955', lat: 10.948500, lng: 106.837800 },
    { id: '11111111-1111-1111-1111-111111111106', ten: 'Bệnh viện Đa khoa KV Định Quán', dc: 'Ấp Hiệp Lực, TT. Định Quán, Huyện Định Quán', hl: '02513851247', lat: 11.198300, lng: 107.362100 },
    { id: '11111111-1111-1111-1111-111111111107', ten: 'Trung tâm Y tế TP. Biên Hòa', dc: 'Số 48 Hà Huy Giáp, P. Trung Dũng, TP. Biên Hòa', hl: '02513822516', lat: 10.952100, lng: 106.821400 },
  ];

  for (const h of hospitals) {
    await pool.request()
      .input('Id', sql.UniqueIdentifier, h.id)
      .input('Ten', sql.NVarChar(200), h.ten)
      .input('DiaChi', sql.NVarChar(300), h.dc)
      .input('Hotline', sql.VarChar(20), h.hl)
      .input('Lat', sql.Decimal(9, 6), h.lat)
      .input('Lng', sql.Decimal(9, 6), h.lng)
      .query(`
        INSERT INTO dbo.Hospitals (id, tenBenhVien, diaChi, hotlineCapCuu, toaDoLat, toaDoLng, trangThaiHopTac)
        VALUES (@Id, @Ten, @DiaChi, @Hotline, @Lat, @Lng, 'ACTIVE');
      `);
  }
  console.log('1. Khởi tạo 7 Bệnh viện đối tác chuẩn.');

  // =========================================================================
  // STEP 2: USERS (Chuẩn đúng 17 tài khoản đại diện đầy đủ vai trò)
  // =========================================================================
  const usersList = [
    // 2.1 Quản trị viên (ADMIN) - 3 người
    { id: '22222222-2222-2222-2222-222222222201', email: 'admin@redcross-bienhoa.vn', vt: 'ADMIN', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222202', email: 'director@redcross-bienhoa.vn', vt: 'ADMIN', hosp: null, pheDuyet: 1, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222206', email: 'it.admin@smartblood.vn', vt: 'ADMIN', hosp: null, pheDuyet: 0, st: 'ACTIVE' },

    // 2.2 Nhân viên Hội Chữ thập đỏ (RED_CROSS_STAFF) - 4 người
    { id: '22222222-2222-2222-2222-222222222203', email: 'staff@redcross-bienhoa.vn', vt: 'RED_CROSS_STAFF', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222207', email: 'dieuphoi@redcross-bienhoa.vn', vt: 'RED_CROSS_STAFF', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222208', email: 'laymau.tam@redcross-bienhoa.vn', vt: 'RED_CROSS_STAFF', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222209', email: 'xetnghiem.khoa@redcross-bienhoa.vn', vt: 'RED_CROSS_STAFF', hosp: null, pheDuyet: 0, st: 'ACTIVE' },

    // 2.3 Nhân viên / Bác sĩ Bệnh viện (HOSPITAL_STAFF) - 6 người
    { id: '22222222-2222-2222-2222-222222222204', email: 'doctor@bvdongnai.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111101', pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222210', email: 'capcuu.dongnai@bvdongnai.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111101', pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222205', email: 'doctor@bvthongnhat.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111102', pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222211', email: 'doctor@bvnhidongdn.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111103', pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222212', email: 'doctor@bvlongkhanh.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111104', pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222213', email: 'doctor@hoanmydongnai.vn', vt: 'HOSPITAL_STAFF', hosp: '11111111-1111-1111-1111-111111111105', pheDuyet: 0, st: 'ACTIVE' },

    // 2.4 Người hiến máu (REGISTERED_DONOR) - 4 người
    { id: '22222222-2222-2222-2222-222222222214', email: 'donor.nguyenvana@gmail.com', vt: 'REGISTERED_DONOR', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222215', email: 'donor.lethib@gmail.com', vt: 'REGISTERED_DONOR', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222216', email: 'donor.phamvanc@gmail.com', vt: 'REGISTERED_DONOR', hosp: null, pheDuyet: 0, st: 'ACTIVE' },
    { id: '22222222-2222-2222-2222-222222222217', email: 'donor.locked@gmail.com', vt: 'REGISTERED_DONOR', hosp: null, pheDuyet: 0, st: 'LOCKED' },
  ];

  for (const u of usersList) {
    await pool.request()
      .input('Id', sql.UniqueIdentifier, u.id)
      .input('Email', sql.NVarChar(255), u.email)
      .input('Hash', sql.VarChar(255), defaultHash)
      .input('VaiTro', sql.VarChar(30), u.vt)
      .input('HospId', sql.UniqueIdentifier, u.hosp)
      .input('PheDuyet', sql.Bit, u.pheDuyet)
      .input('TrangThai', sql.VarChar(20), u.st)
      .query(`
        INSERT INTO dbo.Users (id, email, matKhauHash, vaiTro, hospitalId, laNguoiPheDuyet, emailDaXacThuc, trangThai)
        VALUES (@Id, @Email, @Hash, @VaiTro, @HospId, @PheDuyet, 1, @TrangThai);
      `);
  }
  console.log(`2. Khởi tạo ${usersList.length} Tài khoản Người dùng chuẩn.`);

  // =========================================================================
  // STEP 3: DONATION EVENTS (7 Chiến dịch hiến máu thực tế)
  // =========================================================================
  const events = [
    {
      id: '33333333-3333-3333-3333-333333333301',
      ma: 'SK-BH-202611-01',
      ten: 'Chiến dịch Giọt Hồng Nghĩa Tình - TP. Biên Hòa',
      diadiem: 'Trung tâm Hội Chữ Thập Đỏ Tỉnh Đồng Nai',
      chitiet: 'Số 03 Hoàng Minh Châu, P. Hòa Bình, TP. Biên Hòa',
      ngay: '2026-11-20',
      bd: '07:00:00',
      kt: '11:30:00',
      ct: 150,
      tt: 'ACTIVE',
    },
    {
      id: '33333333-3333-3333-3333-333333333302',
      ma: 'SK-DN-202611-02',
      ten: 'Ngày Hội Hiến Máu Nhân Đạo - ĐH Đồng Nai',
      diadiem: 'Hội trường A, Trường Đại học Đồng Nai',
      chitiet: 'Số 04 Lê Quý Đôn, P. Tân Hiệp, TP. Biên Hòa',
      ngay: '2026-11-22',
      bd: '07:30:00',
      kt: '12:00:00',
      ct: 200,
      tt: 'ACTIVE',
    },
    {
      id: '33333333-3333-3333-3333-333333333303',
      ma: 'SK-LK-202612-01',
      ten: 'Chủ Nhật Đỏ - TP. Long Khánh',
      diadiem: 'Nhà Thiếu nhi TP. Long Khánh',
      chitiet: 'Đường CMT8, P. Xuân An, TP. Long Khánh',
      ngay: '2026-12-06',
      bd: '07:00:00',
      kt: '11:00:00',
      ct: 120,
      tt: 'UPCOMING',
    },
    {
      id: '33333333-3333-3333-3333-333333333304',
      ma: 'SK-NT-202612-02',
      ten: 'Hiến Máu Doanh Nghiệp KCN Nhơn Trạch',
      diadiem: 'Trung tâm Văn hóa Thể thao KCN Nhơn Trạch',
      chitiet: 'KCN Nhơn Trạch 2, Huyện Nhơn Trạch',
      ngay: '2026-12-15',
      bd: '08:00:00',
      kt: '14:00:00',
      ct: 250,
      tt: 'UPCOMING',
    },
    {
      id: '33333333-3333-3333-3333-333333333305',
      ma: 'SK-TB-202610-01',
      ten: 'Hiến Máu Cứu Người - Huyện Trảng Bom',
      diadiem: 'UBND Huyện Trảng Bom',
      chitiet: 'Thị trấn Trảng Bom, Huyện Trảng Bom',
      ngay: '2026-10-15',
      bd: '07:00:00',
      kt: '11:30:00',
      ct: 100,
      tt: 'COMPLETED',
    },
    {
      id: '33333333-3333-3333-3333-333333333306',
      ma: 'SK-DQ-202609-01',
      ten: 'Giọt Máu Tri Ân - Huyện Định Quán',
      diadiem: 'Trung tâm Y tế Huyện Định Quán',
      chitiet: 'TT. Định Quán, Huyện Định Quán',
      ngay: '2026-09-20',
      bd: '07:00:00',
      kt: '11:30:00',
      ct: 120,
      tt: 'COMPLETED',
    },
    {
      id: '33333333-3333-3333-3333-333333333307',
      ma: 'SK-LT-202610-02',
      ten: 'Nghĩa Tình Long Thành - Đợt 2',
      diadiem: 'Hội trường Khối Vận Huyện Long Thành',
      chitiet: 'Thị trấn Long Thành, Huyện Long Thành',
      ngay: '2026-10-28',
      bd: '07:00:00',
      kt: '11:30:00',
      ct: 110,
      tt: 'COMPLETED',
    },
  ];

  for (const ev of events) {
    await pool.request()
      .input('Id', sql.UniqueIdentifier, ev.id)
      .input('Ma', sql.VarChar(40), ev.ma)
      .input('Ten', sql.NVarChar(200), ev.ten)
      .input('DiaDiem', sql.NVarChar(200), ev.diadiem)
      .input('DiaChiChiTiet', sql.NVarChar(300), ev.chitiet)
      .input('Ngay', sql.Date, ev.ngay)
      .input('BatDau', sql.VarChar(10), ev.bd)
      .input('KetThuc', sql.VarChar(10), ev.kt)
      .input('ChiTieu', sql.Int, ev.ct)
      .input('TrangThai', sql.VarChar(20), ev.tt)
      .query(`
        INSERT INTO dbo.DonationEvents (id, maSuKien, tenSuKien, diaDiem, diaChiChiTiet, ngayToChuc, gioBatDau, gioKetThuc, chiTieuSoLuong, trangThai)
        VALUES (@Id, @Ma, @Ten, @DiaDiem, @DiaChiChiTiet, @Ngay, CAST(@BatDau AS TIME(0)), CAST(@KetThuc AS TIME(0)), @ChiTieu, @TrangThai);
      `);
  }
  console.log('3. Khởi tạo 7 Chiến dịch hiến máu chuẩn.');

  // =========================================================================
  // STEP 4: DONORS (15 người hiến: 10 thông thường + 5 nhóm máu hiếm)
  // =========================================================================
  const donorsData = [
    // 10 người hiến phổ thông (Rh+)
    { id: '44444444-4444-4444-4444-444444444401', cccd: '075095001001', hoTen: 'Nguyễn Văn An', ns: '1995-03-15', gt: 'NAM', sdt: '0912345001', dc: 'Phường Tam Hiệp, TP. Biên Hòa', nm: 'O', rh: '+', hiem: 0, uid: '22222222-2222-2222-2222-222222222214' },
    { id: '44444444-4444-4444-4444-444444444402', cccd: '075196001002', hoTen: 'Trần Thị Bích', ns: '1996-07-22', gt: 'NU', sdt: '0912345002', dc: 'Phường Tân Tiến, TP. Biên Hòa', nm: 'A', rh: '+', hiem: 0, uid: '22222222-2222-2222-2222-222222222215' },
    { id: '44444444-4444-4444-4444-444444444403', cccd: '075094001003', hoTen: 'Lê Hoàng Cường', ns: '1994-11-05', gt: 'NAM', sdt: '0912345003', dc: 'Phường Quang Vinh, TP. Biên Hòa', nm: 'B', rh: '+', hiem: 0, uid: '22222222-2222-2222-2222-222222222216' },
    { id: '44444444-4444-4444-4444-444444444404', cccd: '075198001004', hoTen: 'Phạm Thu Dung', ns: '1998-02-18', gt: 'NU', sdt: '0912345004', dc: 'Phường Trảng Dài, TP. Biên Hòa', nm: 'AB', rh: '+', hiem: 0, uid: null },
    { id: '44444444-4444-4444-4444-444444444405', cccd: '075092001005', hoTen: 'Vũ Đức Em', ns: '1992-09-30', gt: 'NAM', sdt: '0912345005', dc: 'Phường Hố Nai, TP. Biên Hòa', nm: 'O', rh: '+', hiem: 0, uid: null },
    { id: '44444444-4444-4444-4444-444444444406', cccd: '075197001006', hoTen: 'Đỗ Thị Hạnh', ns: '1997-12-12', gt: 'NU', sdt: '0912345006', dc: 'Phường Thống Nhất, TP. Biên Hòa', nm: 'A', rh: '+', hiem: 0, uid: null },
    { id: '44444444-4444-4444-4444-444444444407', cccd: '075093001007', hoTen: 'Bùi Gia Khang', ns: '1993-05-08', gt: 'NAM', sdt: '0912345007', dc: 'Thị trấn Long Thành, Huyện Long Thành', nm: 'B', rh: '+', hiem: 0, uid: '22222222-2222-2222-2222-222222222217' },
    { id: '44444444-4444-4444-4444-444444444408', cccd: '075199001008', hoTen: 'Ngô Mỹ Linh', ns: '1999-08-25', gt: 'NU', sdt: '0912345008', dc: 'Thị trấn Trảng Bom, Huyện Trảng Bom', nm: 'O', rh: '+', hiem: 0, uid: null },
    { id: '44444444-4444-4444-4444-444444444409', cccd: '075091001009', hoTen: 'Đinh Minh Nam', ns: '1991-04-14', gt: 'NAM', sdt: '0912345009', dc: 'Phường Xuân An, TP. Long Khánh', nm: 'A', rh: '+', hiem: 0, uid: null },
    { id: '44444444-4444-4444-4444-444444444410', cccd: '075195001010', hoTen: 'Hoàng Kim Oanh', ns: '1995-10-10', gt: 'NU', sdt: '0912345010', dc: 'Xã Phú Hội, Huyện Nhơn Trạch', nm: 'B', rh: '+', hiem: 0, uid: null },

    // 5 người hiến NHÓM MÁU HIẾM (Rh-) - Lưu vào Két Máu Hiếm
    { id: '44444444-4444-4444-4444-444444444411', cccd: '075090001011', hoTen: 'Phan Văn Phong', ns: '1990-01-20', gt: 'NAM', sdt: '0908111011', dc: 'P. Bửu Long, TP. Biên Hòa', nm: 'O', rh: '-', hiem: 1, uid: null },
    { id: '44444444-4444-4444-4444-444444444412', cccd: '075193001012', hoTen: 'Trịnh Thúy Quỳnh', ns: '1993-06-18', gt: 'NU', sdt: '0908111012', dc: 'P. Tân Phong, TP. Biên Hòa', nm: 'A', rh: '-', hiem: 1, uid: null },
    { id: '44444444-4444-4444-4444-444444444413', cccd: '075096001013', hoTen: 'Lâm Tuấn Sơn', ns: '1996-03-03', gt: 'NAM', sdt: '0908111013', dc: 'P. Tam Hòa, TP. Biên Hòa', nm: 'B', rh: '-', hiem: 1, uid: null },
    { id: '44444444-4444-4444-4444-444444444414', cccd: '075194001014', hoTen: 'Võ Thanh Trúc', ns: '1994-09-09', gt: 'NU', sdt: '0908111014', dc: 'TT. Định Quán, Huyện Định Quán', nm: 'AB', rh: '-', hiem: 1, uid: null },
    { id: '44444444-4444-4444-4444-444444444415', cccd: '075097001015', hoTen: 'Mai Quốc Uy', ns: '1997-11-28', gt: 'NAM', sdt: '0908111015', dc: 'P. Tân Hiệp, TP. Biên Hòa', nm: 'O', rh: '-', hiem: 1, uid: null },
  ];

  for (const d of donorsData) {
    await pool.request()
      .input('Id', sql.UniqueIdentifier, d.id)
      .input('Cccd', sql.Char(12), d.cccd)
      .input('HoTen', sql.NVarChar(150), d.hoTen)
      .input('NgaySinh', sql.Date, d.ns)
      .input('GioiTinh', sql.NVarChar(10), d.gt)
      .input('Sdt', sql.VarChar(15), d.hiem ? null : d.sdt)
      .input('DiaChi', sql.NVarChar(300), d.hiem ? null : d.dc)
      .input('NhomMau', sql.VarChar(2), d.nm)
      .input('Rh', sql.Char(1), d.rh)
      .input('Hiem', sql.Bit, d.hiem)
      .input('UserId', sql.UniqueIdentifier, d.uid)
      .query(`
        INSERT INTO dbo.Donors (id, cccd, hoTen, ngaySinh, gioiTinh, soDienThoai, diaChi, nhomMau, rhFactor, laNhomMauHiem, userId)
        VALUES (@Id, @Cccd, @HoTen, @NgaySinh, @GioiTinh, @Sdt, @DiaChi, @NhomMau, @Rh, @Hiem, @UserId);
      `);

    if (d.hiem) {
      const encPhone = encryptField(d.sdt);
      const encAddr = encryptField(d.dc);
      await pool.request()
        .input('DonorId', sql.UniqueIdentifier, d.id)
        .input('NhomMauHiem', sql.VarChar(20), `${d.nm}${d.rh}`)
        .input('KeyVersion', sql.Int, 1)
        .input('EncPhone', sql.VarBinary(512), encPhone.ciphertext)
        .input('IvPhone', sql.VarBinary(16), encPhone.iv)
        .input('TagPhone', sql.VarBinary(32), encPhone.authTag)
        .input('EncAddress', sql.VarBinary(1024), encAddr.ciphertext)
        .input('IvAddress', sql.VarBinary(16), encAddr.iv)
        .input('TagAddress', sql.VarBinary(32), encAddr.authTag)
        .query(`
          INSERT INTO dbo.RareBloodVault (donorId, nhomMauHiem, keyVersion, encryptedPhone, ivPhone, authTagPhone, encryptedAddress, ivAddress, authTagAddress)
          VALUES (@DonorId, @NhomMauHiem, @KeyVersion, @EncPhone, @IvPhone, @TagPhone, @EncAddress, @IvAddress, @TagAddress);
        `);
    }
  }
  console.log(`4. Khởi tạo 15 Người hiến chuẩn (5 hồ sơ Nhóm Máu Hiếm được niêm phong AES-256-GCM).`);

  // =========================================================================
  // STEP 5: VAULT UNLOCK REQUESTS (Đúng 3 yêu cầu mở két mẫu cho Két máu hiếm)
  // =========================================================================
  const doctorUserId = '22222222-2222-2222-2222-222222222204'; // doctor@bvdongnai.vn
  const directorUserId = '22222222-2222-2222-2222-222222222202'; // director@redcross-bienhoa.vn
  const staffUserId = '22222222-2222-2222-2222-222222222203';  // staff@redcross-bienhoa.vn

  await pool.request()
    .input('ReqId', sql.UniqueIdentifier, doctorUserId)
    .input('DonorId', sql.UniqueIdentifier, donorsData[10].id) // Phan Văn Phong (O-)
    .input('Ba', sql.NVarChar(50), 'BA-EMERG-2026-901')
    .query(`
      INSERT INTO dbo.VaultUnlockRequests (requesterId, donorId, maBenhAn, trangThai, expiresAt)
      VALUES (@ReqId, @DonorId, @Ba, 'PENDING', DATEADD(HOUR, 2, SYSUTCDATETIME()));
    `);

  await pool.request()
    .input('ReqId', sql.UniqueIdentifier, doctorUserId)
    .input('ApproverId', sql.UniqueIdentifier, directorUserId)
    .input('DonorId', sql.UniqueIdentifier, donorsData[11].id) // Trịnh Thúy Quỳnh (A-)
    .input('Ba', sql.NVarChar(50), 'BA-EMERG-2026-802')
    .query(`
      INSERT INTO dbo.VaultUnlockRequests (requesterId, donorId, maBenhAn, approverId, approvedAt, trangThai, expiresAt)
      VALUES (@ReqId, @DonorId, @Ba, @ApproverId, SYSUTCDATETIME(), 'APPROVED', DATEADD(MINUTE, 15, SYSUTCDATETIME()));
    `);

  await pool.request()
    .input('ReqId', sql.UniqueIdentifier, doctorUserId)
    .input('ApproverId', sql.UniqueIdentifier, directorUserId)
    .input('DonorId', sql.UniqueIdentifier, donorsData[13].id) // Võ Thanh Trúc (AB-)
    .input('Ba', sql.NVarChar(50), 'BA-EMERG-2026-703')
    .query(`
      INSERT INTO dbo.VaultUnlockRequests (requesterId, donorId, maBenhAn, approverId, approvedAt, trangThai, expiresAt)
      VALUES (@ReqId, @DonorId, @Ba, @ApproverId, DATEADD(HOUR, -2, SYSUTCDATETIME()), 'APPROVED', DATEADD(HOUR, -1, SYSUTCDATETIME()));
    `);
  console.log('5. Khởi tạo 3 Yêu cầu mở Két máu hiếm mẫu (1 PENDING, 1 APPROVED, 1 EXPIRED).');

  // =========================================================================
  // STEP 6: LIVE ACTIVE EVENT QUEUE (Chiến dịch SK-BH-202611-01 hôm nay)
  // =========================================================================
  const activeEventId = '33333333-3333-3333-3333-333333333301';
  const queueItems = [
    // 6.1 Chờ khám lâm sàng (CHO_KHAM) - 3 người
    { stt: 10, donorId: donorsData[0].id, vol: 350, step: 'CHO_KHAM' },
    { stt: 11, donorId: donorsData[1].id, vol: 350, step: 'CHO_KHAM' },
    { stt: 12, donorId: donorsData[10].id, vol: 450, step: 'CHO_KHAM' }, // Hiếm O-

    // 6.2 Chờ xét nghiệm nhanh (CHO_XET_NGHIEM) - 2 người
    { stt: 13, donorId: donorsData[2].id, vol: 350, step: 'CHO_XET_NGHIEM', exam: { haThu: 120, haTruong: 80, tim: 75, kg: 65 } },
    { stt: 14, donorId: donorsData[3].id, vol: 350, step: 'CHO_XET_NGHIEM', exam: { haThu: 115, haTruong: 75, tim: 78, kg: 52 } },

    // 6.3 Chờ lấy máu (CHO_LAY_MAU) - 2 người
    { stt: 16, donorId: donorsData[4].id, vol: 450, step: 'CHO_LAY_MAU', exam: { haThu: 125, haTruong: 82, tim: 76, kg: 72 }, test: { hb: 138, nm: 'O', rh: '+' } },
    { stt: 17, donorId: donorsData[5].id, vol: 350, step: 'CHO_LAY_MAU', exam: { haThu: 118, haTruong: 78, tim: 80, kg: 58 }, test: { hb: 128, nm: 'A', rh: '+' } },

    // 6.4 Tạm hoãn (TAM_HOAN) - 2 người
    { stt: 18, donorId: donorsData[6].id, vol: 350, step: 'TAM_HOAN', exam: { haThu: 165, haTruong: 105, tim: 98, kg: 80, lydo: 'Huyết áp tâm thu cao (165 mmHg)' } },
    { stt: 19, donorId: donorsData[7].id, vol: 350, step: 'TAM_HOAN', exam: { haThu: 90, haTruong: 60, tim: 68, kg: 43, lydo: 'Cân nặng dưới 45kg không đủ điều kiện' } },

    // 6.5 Đã hoàn thành (HOAN_THANH) - 1 người
    { stt: 8, donorId: donorsData[8].id, vol: 350, step: 'HOAN_THANH', exam: { haThu: 120, haTruong: 80, tim: 72, kg: 62 }, test: { hb: 135, nm: 'A', rh: '+' }, bag: 'BAG-2026-000010' },
  ];

  for (const q of queueItems) {
    const checkInId = crypto.randomUUID();
    const clientReqId = crypto.randomUUID();
    const trackingToken = crypto.randomBytes(32).toString('hex');

    await pool.request()
      .input('Id', sql.UniqueIdentifier, checkInId)
      .input('EventId', sql.UniqueIdentifier, activeEventId)
      .input('DonorId', sql.UniqueIdentifier, q.donorId)
      .input('Stt', sql.Int, q.stt)
      .input('ReqId', sql.UniqueIdentifier, clientReqId)
      .input('Vol', sql.Int, q.vol)
      .input('Step', sql.VarChar(20), q.step)
      .input('Token', sql.VarChar(128), trackingToken)
      .input('LyDo', sql.NVarChar(500), q.exam?.lydo ?? null)
      .query(`
        INSERT INTO dbo.DonorCheckIns (id, eventId, donorId, stt, clientRequestId, luongMauDangKy, daDongYXuLyDuLieu, khaiBaoSucKhoe, buocHienTai, lyDoTamHoan, trackingToken)
        VALUES (@Id, @EventId, @DonorId, @Stt, @ReqId, @Vol, 1, N'Khỏe mạnh, không có tiền sử bệnh lý', @Step, @LyDo, @Token);
      `);

    if (q.exam) {
      await pool.request()
        .input('CheckInId', sql.UniqueIdentifier, checkInId)
        .input('BacSiId', sql.UniqueIdentifier, doctorUserId)
        .input('Thu', sql.Int, q.exam.haThu)
        .input('Truong', sql.Int, q.exam.haTruong)
        .input('Tim', sql.Int, q.exam.tim)
        .input('Kg', sql.Decimal(5, 2), q.exam.kg)
        .input('Vol', sql.Int, q.step === 'TAM_HOAN' ? null : q.vol)
        .input('KetLuan', sql.VarChar(20), q.step === 'TAM_HOAN' ? 'TAM_HOAN' : 'DAT')
        .input('LyDo', sql.NVarChar(500), q.exam.lydo ?? null)
        .query(`
          INSERT INTO dbo.ClinicalExams (checkInId, bacSiId, huyetApTamThu, huyetApTamTruong, nhipTim, canNang, theTichDuocPhep, ketLuan, lyDoTuChoi)
          VALUES (@CheckInId, @BacSiId, @Thu, @Truong, @Tim, @Kg, @Vol, @KetLuan, @LyDo);
        `);
    }

    if (q.test) {
      await pool.request()
        .input('CheckInId', sql.UniqueIdentifier, checkInId)
        .input('KtvId', sql.UniqueIdentifier, staffUserId)
        .input('Hb', sql.Decimal(4, 1), q.test.hb)
        .input('Nm', sql.VarChar(2), q.test.nm)
        .input('Rh', sql.Char(1), q.test.rh)
        .query(`
          INSERT INTO dbo.ScreeningTests (checkInId, kyThuatVienId, hemoglobin, hbsagTest, hcvTest, hivTest, nhomMauSoBo, rhFactorSoBo, ketLuan)
          VALUES (@CheckInId, @KtvId, @Hb, 'AM_TINH', 'AM_TINH', 'AM_TINH', @Nm, @Rh, 'DAT');
        `);
    }

    if (q.bag) {
      const bagId = crypto.randomUUID();
      await pool.request()
        .input('Id', sql.UniqueIdentifier, bagId)
        .input('CheckInId', sql.UniqueIdentifier, checkInId)
        .input('DonorId', sql.UniqueIdentifier, q.donorId)
        .input('Barcode', sql.VarChar(30), q.bag)
        .input('Qr', sql.NVarChar(200), `SMARTBLOOD:${q.bag}`)
        .input('Nm', sql.VarChar(2), q.test.nm)
        .input('Rh', sql.Char(1), q.test.rh)
        .input('TheTich', sql.Int, q.vol)
        .query(`
          INSERT INTO dbo.BloodBags (id, checkInId, maVachTuiMau, qrCode, nhomMau, rhFactor, theTich, ngayLayMau, ngayHetHan, trangThai, ketQuaSangLoc, viTriKhoLanh)
          VALUES (@Id, @CheckInId, @Barcode, @Qr, @Nm, @Rh, @TheTich, SYSUTCDATETIME(), DATEADD(DAY, 35, SYSUTCDATETIME()), 'QUARANTINE', NULL, N'Khu cách ly A - Khay 1');

          INSERT INTO dbo.DonationHistory (donorId, checkInId, bloodBagId, ngayHien, theTich, trangThai)
          VALUES (@DonorId, @CheckInId, @Id, SYSUTCDATETIME(), @TheTich, 'HOAN_THANH');
        `);
    }
  }
  console.log('6. Khởi tạo Tiến trình bàn tiếp nhận y tế trực tiếp cho chiến dịch SK-BH-202611-01.');

  // =========================================================================
  // STEP 7: KHO MÁU FEFO & CÁCH LY & VẬN CHUYỂN
  // Đảm bảo người hiến nào thì túi máu mang đúng nhóm máu đó (100% y khoa thực tế)
  // =========================================================================
  const completedEvents = [
    '33333333-3333-3333-3333-333333333305', // SK-TB-202610-01
    '33333333-3333-3333-3333-333333333306', // SK-DQ-202609-01
    '33333333-3333-3333-3333-333333333307', // SK-LT-202610-02
  ];

  const donorsByGroup = {
    'O+': donorsData.filter(d => d.nm === 'O' && d.rh === '+'),
    'O-': donorsData.filter(d => d.nm === 'O' && d.rh === '-'),
    'A+': donorsData.filter(d => d.nm === 'A' && d.rh === '+'),
    'A-': donorsData.filter(d => d.nm === 'A' && d.rh === '-'),
    'B+': donorsData.filter(d => d.nm === 'B' && d.rh === '+'),
    'B-': donorsData.filter(d => d.nm === 'B' && d.rh === '-'),
    'AB+': donorsData.filter(d => d.nm === 'AB' && d.rh === '+'),
    'AB-': donorsData.filter(d => d.nm === 'AB' && d.rh === '-'),
  };

  const inventoryBags = [
    // Nhóm O+ (3 in stock, 1 quarantine, 1 hospital received)
    { nm: 'O', rh: '+', vol: 350, days: 7, st: 'IN_STOCK', pos: 'Tủ O1 - Ngăn 1' },
    { nm: 'O', rh: '+', vol: 450, days: 12, st: 'IN_STOCK', pos: 'Tủ O1 - Ngăn 2' },
    { nm: 'O', rh: '+', vol: 350, days: 20, st: 'IN_STOCK', pos: 'Tủ O1 - Ngăn 3' },
    { nm: 'O', rh: '+', vol: 350, days: 32, st: 'QUARANTINE', pos: 'Khu cách ly O - Khay 1' },
    { nm: 'O', rh: '+', vol: 350, days: 25, st: 'HOSPITAL_RECEIVED', pos: 'Kho trữ máu BV Hoàn Mỹ', hospId: '11111111-1111-1111-1111-111111111105' },

    // Nhóm O- (Máu hiếm - 3 in stock, 1 quarantine)
    { nm: 'O', rh: '-', vol: 350, days: 10, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 1' },
    { nm: 'O', rh: '-', vol: 450, days: 18, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 1' },
    { nm: 'O', rh: '-', vol: 350, days: 28, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 1' },
    { nm: 'O', rh: '-', vol: 450, days: 34, st: 'QUARANTINE', pos: 'Khu cách ly Rh- Khay 1' },

    // Nhóm A+ (2 in stock, 1 quarantine, 1 in transit)
    { nm: 'A', rh: '+', vol: 350, days: 9, st: 'IN_STOCK', pos: 'Tủ A1 - Ngăn 1' },
    { nm: 'A', rh: '+', vol: 450, days: 15, st: 'IN_STOCK', pos: 'Tủ A1 - Ngăn 2' },
    { nm: 'A', rh: '+', vol: 350, days: 30, st: 'QUARANTINE', pos: 'Khu cách ly A - Khay 1' },
    { nm: 'A', rh: '+', vol: 350, days: 22, st: 'IN_TRANSIT', pos: 'Thùng lạnh xe 60A-882.15', hospId: '11111111-1111-1111-1111-111111111103' },

    // Nhóm A- (Máu hiếm - 2 in stock, 1 quarantine)
    { nm: 'A', rh: '-', vol: 350, days: 14, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 2' },
    { nm: 'A', rh: '-', vol: 450, days: 25, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 2' },
    { nm: 'A', rh: '-', vol: 350, days: 33, st: 'QUARANTINE', pos: 'Khu cách ly Rh- Khay 2' },

    // Nhóm B+ (2 in stock, 1 quarantine, 1 in transit)
    { nm: 'B', rh: '+', vol: 350, days: 8, st: 'IN_STOCK', pos: 'Tủ B1 - Ngăn 1' },
    { nm: 'B', rh: '+', vol: 450, days: 22, st: 'IN_STOCK', pos: 'Tủ B1 - Ngăn 2' },
    { nm: 'B', rh: '+', vol: 350, days: 31, st: 'QUARANTINE', pos: 'Khu cách ly B - Khay 1' },
    { nm: 'B', rh: '+', vol: 450, days: 24, st: 'IN_TRANSIT', pos: 'Thùng lạnh xe 60B-115.01', hospId: '11111111-1111-1111-1111-111111111102' },

    // Nhóm B- (Máu hiếm - 2 in stock)
    { nm: 'B', rh: '-', vol: 350, days: 15, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 3' },
    { nm: 'B', rh: '-', vol: 450, days: 26, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 3' },

    // Nhóm AB+ (2 in stock, 1 quarantine)
    { nm: 'AB', rh: '+', vol: 350, days: 11, st: 'IN_STOCK', pos: 'Tủ AB - Ngăn 1' },
    { nm: 'AB', rh: '+', vol: 450, days: 19, st: 'IN_STOCK', pos: 'Tủ AB - Ngăn 2' },
    { nm: 'AB', rh: '+', vol: 350, days: 35, st: 'QUARANTINE', pos: 'Khu cách ly AB - Khay 1' },

    // Nhóm AB- (Máu hiếm - 2 in stock)
    { nm: 'AB', rh: '-', vol: 350, days: 16, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 4' },
    { nm: 'AB', rh: '-', vol: 450, days: 27, st: 'IN_STOCK', pos: 'Két bảo quản Rh- Ngăn 4' },
  ];

  const groupCounter = {};
  const bagIdByBarcode = {};

  let bagNum = 100;
  for (let i = 0; i < inventoryBags.length; i++) {
    bagNum++;
    const b = inventoryBags[i];
    const key = `${b.nm}${b.rh}`;
    groupCounter[key] = (groupCounter[key] || 0) + 1;

    const candidates = donorsByGroup[key];
    const donor = candidates[(groupCounter[key] - 1) % candidates.length];
    const eventId = completedEvents[Math.floor((groupCounter[key] - 1) / candidates.length) % completedEvents.length];

    const bagBarcode = `BAG-2026-${String(bagNum).padStart(6, '0')}`;
    const pastCheckInId = crypto.randomUUID();
    const pastClientReqId = crypto.randomUUID();
    const pastToken = crypto.randomBytes(32).toString('hex');

    await pool.request()
      .input('Id', sql.UniqueIdentifier, pastCheckInId)
      .input('EventId', sql.UniqueIdentifier, eventId)
      .input('DonorId', sql.UniqueIdentifier, donor.id)
      .input('Stt', sql.Int, bagNum)
      .input('ReqId', sql.UniqueIdentifier, pastClientReqId)
      .input('Vol', sql.Int, b.vol)
      .input('Token', sql.VarChar(128), pastToken)
      .query(`
        INSERT INTO dbo.DonorCheckIns (id, eventId, donorId, stt, clientRequestId, luongMauDangKy, daDongYXuLyDuLieu, khaiBaoSucKhoe, buocHienTai, trackingToken)
        VALUES (@Id, @EventId, @DonorId, @Stt, @ReqId, @Vol, 1, N'Đã hoàn thành hiến máu', 'HOAN_THANH', @Token);
      `);

    const expiryDate = new Date(Date.now() + b.days * 86400000);
    const bagId = crypto.randomUUID();
    bagIdByBarcode[bagBarcode] = { id: bagId, ...b };

    await pool.request()
      .input('Id', sql.UniqueIdentifier, bagId)
      .input('CheckInId', sql.UniqueIdentifier, pastCheckInId)
      .input('Barcode', sql.VarChar(30), bagBarcode)
      .input('Qr', sql.NVarChar(200), `SMARTBLOOD:${bagBarcode}`)
      .input('Nm', sql.VarChar(2), b.nm)
      .input('Rh', sql.Char(1), b.rh)
      .input('TheTich', sql.Int, b.vol)
      .input('HanDung', sql.DateTime2(3), expiryDate)
      .input('TrangThai', sql.VarChar(25), b.st)
      .input('KetQua', sql.VarChar(20), b.st === 'QUARANTINE' ? null : 'DAT')
      .input('ViTri', sql.NVarChar(100), b.pos)
      .input('HospId', sql.UniqueIdentifier, b.hospId ?? null)
      .query(`
        INSERT INTO dbo.BloodBags (id, checkInId, maVachTuiMau, qrCode, nhomMau, rhFactor, theTich, ngayLayMau, ngayHetHan, trangThai, ketQuaSangLoc, viTriKhoLanh, destinationHospitalId)
        VALUES (@Id, @CheckInId, @Barcode, @Qr, @Nm, @Rh, @TheTich, DATEADD(DAY, -14, SYSUTCDATETIME()), @HanDung, @TrangThai, @KetQua, @ViTri, @HospId);
      `);

    if (b.st === 'IN_STOCK' || b.st === 'HOSPITAL_RECEIVED' || b.st === 'IN_TRANSIT') {
      await pool.request()
        .input('DonorId', sql.UniqueIdentifier, donor.id)
        .input('CheckInId', sql.UniqueIdentifier, pastCheckInId)
        .input('BagId', sql.UniqueIdentifier, bagId)
        .input('Vol', sql.Int, b.vol)
        .query(`
          INSERT INTO dbo.DonationHistory (donorId, checkInId, bloodBagId, ngayHien, theTich, trangThai)
          VALUES (@DonorId, @CheckInId, @BagId, DATEADD(DAY, -14, SYSUTCDATETIME()), @Vol, 'HOAN_THANH');
        `);
    }
  }
  console.log(`7. Khởi tạo ${inventoryBags.length} Túi máu (18 Sẵn sàng FEFO, 7 Cách ly, 2 Đang vận chuyển, 1 Đã bàn giao).`);

  // =========================================================================
  // STEP 8: CẢNH BÁO CẤP CỨU & ĐIỀU PHỐI XE 115
  // =========================================================================
  const emergencyCases = [
    { hospId: '11111111-1111-1111-1111-111111111101', ba: 'BA-CC-2026-001', nm: 'O', rh: '-', soLuong: 3, mucDo: 'NGUY_CAP', tt: 'ACKNOWLEDGED' },
    { hospId: '11111111-1111-1111-1111-111111111103', ba: 'BA-ND-2026-002', nm: 'A', rh: '+', soLuong: 2, mucDo: 'NGUY_CAP', tt: 'PENDING' },
    { hospId: '11111111-1111-1111-1111-111111111102', ba: 'BA-TN-2026-003', nm: 'B', rh: '+', soLuong: 4, mucDo: 'RAT_KHAN', tt: 'DISPATCHED' },
    { hospId: '11111111-1111-1111-1111-111111111104', ba: 'BA-LK-2026-004', nm: 'AB', rh: '-', soLuong: 2, mucDo: 'NGUY_CAP', tt: 'PENDING' },
  ];

  for (const em of emergencyCases) {
    await pool.request()
      .input('HospId', sql.UniqueIdentifier, em.hospId)
      .input('BacSiId', sql.UniqueIdentifier, doctorUserId)
      .input('Ba', sql.NVarChar(50), em.ba)
      .input('Nm', sql.VarChar(2), em.nm)
      .input('Rh', sql.Char(1), em.rh)
      .input('SoLuong', sql.Int, em.soLuong)
      .input('MucDo', sql.VarChar(20), em.mucDo)
      .input('Tt', sql.VarChar(25), em.tt)
      .query(`
        INSERT INTO dbo.EmergencyRequests (hospitalId, bacSiYeuCauId, maBenhAn, nhomMauCan, rhFactor, soLuongTui, mucDoKhan, trangThaiXuLy)
        VALUES (@HospId, @BacSiId, @Ba, @Nm, @Rh, @SoLuong, @MucDo, @Tt);
      `);
  }

  const dispatchesData = [
    {
      id: '55555555-5555-5555-5555-555555555501',
      hospId: '11111111-1111-1111-1111-111111111102', // BVĐK Thống Nhất
      xe: '60B-115.01',
      sdt: '0909123456',
      tt: 'IN_TRANSIT',
      bagBarcodes: ['BAG-2026-000120'], // Túi B+ in transit
    },
    {
      id: '55555555-5555-5555-5555-555555555502',
      hospId: '11111111-1111-1111-1111-111111111103', // BV Nhi đồng Đồng Nai
      xe: '60A-882.15',
      sdt: '0918765432',
      tt: 'IN_TRANSIT',
      bagBarcodes: ['BAG-2026-000113'], // Túi A+ in transit
    },
    {
      id: '55555555-5555-5555-5555-555555555503',
      hospId: '11111111-1111-1111-1111-111111111105', // BV Hoàn Mỹ
      xe: '60B-998.44',
      sdt: '0987115115',
      tt: 'DELIVERED',
      bagBarcodes: ['BAG-2026-000105'], // Túi O+ delivered
    },
  ];

  for (const dp of dispatchesData) {
    await pool.request()
      .input('Id', sql.UniqueIdentifier, dp.id)
      .input('HospId', sql.UniqueIdentifier, dp.hospId)
      .input('StaffId', sql.UniqueIdentifier, staffUserId)
      .input('Xe', sql.VarChar(20), dp.xe)
      .input('Hotline', sql.VarChar(20), dp.sdt)
      .input('Tt', sql.VarChar(20), dp.tt)
      .query(`
        INSERT INTO dbo.HospitalDispatches (id, hospitalId, dispatchedBy, bienSoXe, taiXeHotline, trangThaiGiao)
        VALUES (@Id, @HospId, @StaffId, @Xe, @Hotline, @Tt);
      `);

    for (const barcode of dp.bagBarcodes) {
      const bagInfo = bagIdByBarcode[barcode];
      if (bagInfo) {
        const isDelivered = dp.tt === 'DELIVERED';
        await pool.request()
          .input('Id', sql.UniqueIdentifier, crypto.randomUUID())
          .input('DispId', sql.UniqueIdentifier, dp.id)
          .input('BagId', sql.UniqueIdentifier, bagInfo.id)
          .input('NhanVienNhanId', sql.UniqueIdentifier, isDelivered ? '22222222-2222-2222-2222-222222222213' : null) // doctor@hoanmydongnai.vn
          .input('ThoiGianTiepNhan', sql.DateTime2(3), isDelivered ? new Date() : null)
          .input('NhietDo', sql.Decimal(3, 1), isDelivered ? 4.2 : null)
          .query(`
            INSERT INTO dbo.HospitalDispatchBags (id, dispatchId, bagId, nhanVienNhanId, thoiGianTiepNhan, nhietDoGhiNhan)
            VALUES (@Id, @DispId, @BagId, @NhanVienNhanId, @ThoiGianTiepNhan, @NhietDo);
          `);
      }
    }
  }
  console.log('8. Khởi tạo 4 Ca cấp cứu khẩn cấp & 3 Chuyến xe điều phối 115 (kèm túi máu thực tế trên xe).');

  // =========================================================================
  // STEP 9: AUDIT LOGS (Đúng 25 bản ghi nhật ký kiểm toán tiêu chuẩn, chuỗi SHA-256 liên tục)
  // =========================================================================
  console.log('\n--- BẮT ĐẦU TẠO 25 BẢN GHI AUDIT LOGS CHUẨN SHA-256 ---');

  const auditEvents = [
    { uid: null, act: 'SYSTEM_BOOT', det: 'Khởi động hệ thống SmartBlood Đồng Nai & kiểm tra tích hợp CSDL HienMauDB', ip: '127.0.0.1' },
    { uid: '22222222-2222-2222-2222-222222222201', act: 'LOGIN_SUCCESS', det: 'Quản trị viên admin@redcross-bienhoa.vn đăng nhập thành công', ip: '10.0.1.10' },
    { uid: '22222222-2222-2222-2222-222222222201', act: 'CREATE_EVENT', det: 'Tạo chiến dịch hiến máu lưu động SK-BH-202611-01 (Giọt Hồng Nghĩa Tình - TP. Biên Hòa)', ip: '10.0.1.10' },
    { uid: '22222222-2222-2222-2222-222222222201', act: 'UPDATE_EVENT_STATUS', det: 'Kích hoạt chiến dịch SK-BH-202611-01 sang trạng thái ACTIVE', ip: '10.0.1.10' },
    { uid: '22222222-2222-2222-2222-222222222203', act: 'LOGIN_SUCCESS', det: 'Nhân viên Hội Chữ thập đỏ staff@redcross-bienhoa.vn đăng nhập bàn tiếp nhận', ip: '10.0.1.15' },
    { uid: '22222222-2222-2222-2222-222222222203', act: 'DONOR_CHECKIN', det: 'Tiếp nhận người hiến STT #10 Nguyễn Văn An (CCCD: 075095001001) - Lượng máu: 350ml', ip: '10.0.1.15' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'LOGIN_SUCCESS', det: 'Bác sĩ doctor@bvdongnai.vn đăng nhập phân hệ khám sàng lọc', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'CLINICAL_EXAM', det: 'Khám lâm sàng đạt cho STT #13 Lê Hoàng Cường (HA: 120/80 mmHg, Cân nặng: 65kg)', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'CLINICAL_EXAM', det: 'Tạm hoãn y tế STT #18 Bùi Gia Khang - Lý do: Huyết áp tâm thu cao (165 mmHg)', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222209', act: 'RAPID_SCREENING_TEST', det: 'Xét nghiệm nhanh STT #16: Âm tính HIV, HBsAg, HCV. Hb: 138 g/L. Đủ điều kiện', ip: '10.0.1.22' },
    { uid: '22222222-2222-2222-2222-222222222208', act: 'COLLECT_BLOOD_BAG', det: 'Thu nhận túi máu BAG-2026-000010 (350ml, Nhóm A+) chuyển vào khu cách ly', ip: '10.0.1.25' },
    { uid: '22222222-2222-2222-2222-222222222201', act: 'VAULT_SEAL_DONOR', det: 'Niêm phong danh tính người nhóm máu hiếm O- (Phan Văn Phong) vào Két bảo mật AES-256-GCM', ip: '10.0.1.10' },
    { uid: '22222222-2222-2222-2222-222222222201', act: 'VAULT_SEAL_DONOR', det: 'Niêm phong danh tính người nhóm máu hiếm A- (Trịnh Thúy Quỳnh) vào Két bảo mật AES-256-GCM', ip: '10.0.1.10' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'VAULT_UNLOCK_REQUESTED', det: 'Bác sĩ BVĐK Đồng Nai gửi yêu cầu mở Két máu hiếm cho bệnh án BA-EMERG-2026-901', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222202', act: 'VAULT_UNLOCK_APPROVED', det: 'Giám đốc Hội CTĐ phê duyệt yêu cầu BA-EMERG-2026-802 qua xác thực OTP cơ chế 4 mắt', ip: '10.0.1.12' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'VAULT_REVEAL_VIEWED', det: 'Bác sĩ BVĐK Đồng Nai giải mã AES-256 xem SĐT người hiếm máu hiếm (Thời hạn 15 phút)', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222204', act: 'EMERGENCY_ALERT_CREATED', det: 'BVĐK Đồng Nai phát tín hiệu cấp cứu 115: Cần 3 túi máu O- (BA-CC-2026-001)', ip: '10.0.1.20' },
    { uid: '22222222-2222-2222-2222-222222222203', act: 'EMERGENCY_ACKNOWLEDGED', det: 'Hội Chữ thập đỏ tiếp nhận điều phối cấp cứu cho BVĐK Đồng Nai', ip: '10.0.1.15' },
    { uid: '22222222-2222-2222-2222-222222222203', act: 'DISPATCH_BLOOD_FEFO', det: 'Xuất kho 2 túi máu O- theo thuật toán FEFO (Hạn dùng gần nhất) bàn giao xe 60B-115.01', ip: '10.0.1.15' },
    { uid: '22222222-2222-2222-2222-222222222205', act: 'HOSPITAL_RECEIVE_BAG', det: 'Bác sĩ BV Thống Nhất xác nhận quét mã tiếp nhận túi máu an toàn tại bệnh viện', ip: '10.0.1.30' },
    { uid: null, act: 'LOGIN_FAILED', det: 'Cảnh báo: Đăng nhập sai mật khẩu 5 lần từ địa chỉ IP 192.168.1.99', ip: '192.168.1.99' },
    { uid: null, act: 'LOGIN_TEMP_LOCKED', det: 'Tạm khóa địa chỉ IP 192.168.1.99 trong 15 phút do phát hiện hành vi Brute-force', ip: '192.168.1.99' },
    { uid: '22222222-2222-2222-2222-222222222206', act: 'ADMIN_UPDATE_USER_STATUS', det: 'Admin IT khóa tài khoản donor.locked@gmail.com theo quy định bảo mật hệ thống', ip: '10.0.1.5' },
    { uid: '22222222-2222-2222-2222-222222222206', act: 'ADMIN_CREATE_USER', det: 'Admin cấp tài khoản mới cho Bác sĩ Khoa Cấp cứu BVĐK Đồng Nai (capcuu.dongnai@bvdongnai.vn)', ip: '10.0.1.5' },
    { uid: '22222222-2222-2222-2222-222222222209', act: 'BLOOD_BAG_LAB_RESULT', det: 'Phòng xét nghiệm duyệt kết quả kiểm tra sàng lọc túi máu BAG-2026-000101: ĐẠT', ip: '10.0.1.22' },
  ];

  for (const log of auditEvents) {
    await pool.request()
      .input('UserId', sql.UniqueIdentifier, log.uid)
      .input('HanhDong', sql.VarChar(60), log.act)
      .input('ChiTiet', sql.NVarChar(2000), log.det)
      .input('DiaChiIP', sql.VarChar(45), log.ip)
      .execute('dbo.usp_WriteAuditLog');
  }
  console.log(`9. Đã ghi ${auditEvents.length} bản ghi AuditLogs với chuỗi SHA-256 bất biến hợp lệ 100%.`);

  // =========================================================================
  // STEP 10: TỔNG HỢP KIỂM TRA THỐNG KÊ TOÀN BỘ CƠ SỞ DỮ LIỆU
  // =========================================================================
  const statsRes = await pool.request().query(`
    SELECT
      (SELECT COUNT(*) FROM dbo.Users) AS [Users (Người dùng)],
      (SELECT COUNT(*) FROM dbo.Donors) AS [Donors (Người hiến)],
      (SELECT COUNT(*) FROM dbo.RareBloodVault) AS [RareVault (Két hiếm)],
      (SELECT COUNT(*) FROM dbo.VaultUnlockRequests) AS [VaultRequests (Mở két)],
      (SELECT COUNT(*) FROM dbo.DonationEvents) AS [Events (Chiến dịch)],
      (SELECT COUNT(*) FROM dbo.DonorCheckIns WHERE eventId = '33333333-3333-3333-3333-333333333301') AS [Bàn khám hôm nay],
      (SELECT COUNT(*) FROM dbo.BloodBags WHERE trangThai = 'IN_STOCK') AS [Kho sẵn sàng (FEFO)],
      (SELECT COUNT(*) FROM dbo.BloodBags WHERE trangThai = 'QUARANTINE') AS [Chờ sàng lọc (Cách ly)],
      (SELECT COUNT(*) FROM dbo.BloodBags WHERE trangThai = 'IN_TRANSIT') AS [Đang trên xe 115],
      (SELECT COUNT(*) FROM dbo.BloodBags WHERE trangThai = 'HOSPITAL_RECEIVED') AS [BV đã tiếp nhận],
      (SELECT COUNT(*) FROM dbo.EmergencyRequests) AS [Yêu cầu cấp cứu SOS],
      (SELECT COUNT(*) FROM dbo.HospitalDispatches) AS [Chuyến xe điều phối],
      (SELECT COUNT(*) FROM dbo.HospitalDispatchBags) AS [Túi máu trên xe],
      (SELECT COUNT(*) FROM dbo.AuditLogs) AS [Nhật ký AuditLogs]
  `);

  console.log('\n===================================================================================');
  console.log('=== KẾT QUẢ ĐỒNG BỘ DỮ LIỆU CHUẨN THỰC TẾ CHO TẤT CẢ CÁC MENU TRÊN TOÀN HỆ THỐNG ===');
  console.log('===================================================================================');
  console.table(statsRes.recordset);

  await pool.close();
}

cleanAndSeedMaster().catch((err) => {
  console.error('Lỗi khi chạy cleanAndSeedMaster:', err);
  process.exit(1);
});
