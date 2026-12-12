export type UserRole = 'ADMIN' | 'RED_CROSS_STAFF' | 'HOSPITAL_STAFF' | 'REGISTERED_DONOR';

export type BloodType = 'A' | 'B' | 'AB' | 'O';
export type RhFactor = '+' | '-';

export interface AuthUser {
  userId: string;
  email: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
}

export interface DonorProfile {
  donorId: string;
  cccd: string;
  hoTen: string;
  ngaySinh: string;
  gioiTinh: string;
  soDienThoai: string | null;
  diaChi: string | null;
  nhomMau: BloodType | null;
  rhFactor: RhFactor | null;
  laNhomMauHiem: boolean;
  avatarUrl?: string | null;
}

export interface HospitalProfile {
  hospitalId: string;
  tenBenhVien: string;
  diaChi: string;
  soDienThoai: string;
}

export type AnyProfile = DonorProfile | HospitalProfile;

export interface UserProfileResponse {
  user: AuthUser;
  profile: AnyProfile | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
  pagination?: PaginationMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown[];
  };
}

export type EventStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface DonationEvent {
  id: string;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  diaChiChiTiet?: string | null;
  ngayToChuc: string;
  gioBatDau: string;
  gioKetThuc: string;
  chiTieuSoLuong: number;
  trangThai: EventStatus;
  ghiChu?: string | null;
}

export interface EventProgress {
  eventId: string;
  maSuKien: string;
  tenSuKien: string;
  trangThai: EventStatus;
  chiTieuSoLuong: number;
  tongCheckIn: number;
  choKham: number;
  choXetNghiem: number;
  choLayMau: number;
  hoanThanh: number;
  tamHoan: number;
  tongTuiMau: number;
}

export interface DonorRegistrationItem {
  id: string;
  eventId: string;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  ngayToChuc: string;
  donorId: string;
  stt: number;
  thoiGianCheckIn: string;
  luongMauDangKy: number;
  theTichThucTe?: number | null;
  khaiBaoSucKhoe?: string | null;
  buocHienTai: string;
  lyDoTamHoan?: string | null;
  bloodBagStatus?: string | null;
  maVachTuiMau?: string | null;
  hoTen: string;
  cccd: string;
  soDienThoai?: string | null;
  nhomMau?: string | null;
  rhFactor?: string | null;
  trangThaiDuyet: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
  nguoiDuyet?: string | null;
  thoiGianDuyet?: string | null;
  ghiChuDuyet?: string | null;
  soNgayTuLanHienTruoc?: number | null;
  hopLe84Ngay: boolean;
}

export type CheckInStep =
  | 'CHO_KHAM'
  | 'CHO_XET_NGHIEM'
  | 'CHO_LAY_MAU'
  | 'HOAN_THANH'
  | 'TAM_HOAN';

export interface MedicalQueueItem {
  checkInId: string;
  eventId?: string;
  stt: number;
  donorId?: string;
  buocHienTai: CheckInStep;
  hoTen: string;
  cccd: string;
  gioiTinh?: 'NAM' | 'NU' | 'KHAC' | string | null;
  ngaySinh?: string | null;
  nhomMau?: BloodType | null;
  rhFactor?: RhFactor | null;
  nhomMauSoBo?: BloodType | null;
  rhFactorSoBo?: RhFactor | null;
  laNhomMauHiem?: boolean;
  luongMauDangKy: 250 | 350 | 450;
  theTichDuocPhep?: number | null;
  lyDoTamHoan?: string | null;
  thoiGianCheckIn: string;
  bloodBagId?: string | null;
  bloodBagStatus?: string | null;
  maVachTuiMau?: string | null;
  barcode?: string;
  theTichThucTe?: number | null;
  viTriKhoLanh?: string | null;
  huyetApTamThu?: number | null;
  huyetApTamTruong?: number | null;
  nhipTim?: number | null;
  canNang?: number | null;
  ketLuanKham?: string | null;
  lyDoTuChoi?: string | null;
  tenBacSiKham?: string | null;
  hemoglobin?: number | null;
  hbsagTest?: string | null;
  hcvTest?: string | null;
  hivTest?: string | null;
  soLanHienTruoc?: number;
  isNewDonor?: boolean;
}

export interface InventorySummaryItem {
  nhomMau: BloodType;
  rhFactor: RhFactor;
  soTuiTrongKho?: number;
  soLuongTui?: number;
  tongTheTichMl: number;
  sapHetHan7Ngay?: number;
  hanDungGanNhat?: string | null;
}

export interface FefoBloodBag {
  id: string;
  maTuiMau: string;
  maVachTuiMau?: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  theTichMl: number;
  theTich?: number;
  ngayLayMau: string;
  ngayHetHan: string;
  viTriKhoLanh?: string | null;
  trangThai: string;
  expiryLevel: 'RED' | 'YELLOW' | 'GREEN';
  daysRemaining: number;
}

export interface QuarantineBloodBag {
  id: string;
  maTuiMau: string;
  maVachTuiMau?: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  theTichMl: number;
  theTich?: number;
  ngayLayMau: string;
  ngayHetHan?: string;
  trangThai?: string;
  viTriKhoLanh?: string | null;
  tenNguoiHien?: string;
}

export interface BloodBagQrData {
  bag: FefoBloodBag;
  qrDataUrl: string;
  qrSvg: string;
  qrPayload: string;
  verifyUrl: string;
}

export interface HospitalItem {
  id: string;
  tenBenhVien: string;
  diaChi: string;
  hotlineCapCuu: string;
}

export interface BloodBagLookupDetail {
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

export interface RareDonorMasked {
  donorId: string;
  hoTen: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  soDienThoaiMasked: string;
  trangThaiKhangNguyen?: string | null;
  lanHienGanNhat?: string | null;
}

export interface RareBloodVaultDonorRecord {
  donorId: string;
  hoTen: string;
  nhomMauHiem: string;
  maskedPhone: string;
}

export type EmergencyStockResponse = 'CON_MAU' | 'HET_MAU';

export interface EmergencyRequestRecord {
  id: string;
  hospitalId: string;
  tenBenhVien?: string;
  maBenhAn: string;
  nhomMauCan: BloodType;
  rhFactor: RhFactor;
  soLuongTui: number;
  mucDoKhan: 'NGUY_CAP' | 'RAT_KHAN';
  trangThaiXuLy: string;
  thoiGianXacNhan?: string | null;
  phanHoiKhoMau?: EmergencyStockResponse | null;
  ghiChuPhanHoi?: string | null;
  thoiGianPhanHoi?: string | null;
  nguoiPhanHoiEmail?: string | null;
  thoiGianBaoLanhDao?: string | null;
  createdAt: string;
}

export interface EmergencyRequestItem {
  id: string;
  hospitalId: string;
  tenBenhVien?: string;
  bloodType: BloodType;
  rhFactor: RhFactor;
  unitsNeeded: number;
  urgencyLevel: 'NGUY_CAP' | 'RAT_KHAN';
  patientCaseId: string;
  trangThai: string;
  phanHoiKhoMau?: EmergencyStockResponse | null;
  ghiChuPhanHoi?: string | null;
  thoiGianPhanHoi?: string | null;
  nguoiPhanHoiEmail?: string | null;
  thoiGianBaoLanhDao?: string | null;
  createdAt: string;
}

export interface DispatchItem {
  id: string;
  hospitalId: string;
  tenBenhVien?: string;
  tenBenhVienXuat?: string;
  emergencyRequestId: string | null;
  bienSoXe: string;
  taiXeHotline: string;
  trangThaiGiao: string;
  soTuiMau: number;
  thoiGianXuatKho: string;
  nhomMauList?: string | null;
  maVachTuiMauList?: string | null;
  thoiGianTiepNhan?: string | null;
  nguoiTiepNhan?: string | null;
  nhietDoGhiNhan?: number | null;
  soTuiDaNhan?: number;
}

export interface DonorHistoryItem {
  id: string;
  ngayHien: string;
  theTichMl: number;
  tenSuKien: string;
  diaDiem: string;
  nhomMau?: BloodType | null;
  rhFactor?: RhFactor | null;
  trangThaiTuiMau?: string | null;
}

export interface DonorHistorySummary {
  hoTen: string;
  nhomMau?: BloodType | null;
  rhFactor?: RhFactor | null;
  tongSoLanHien: number;
  tongTheTichMl: number;
  lanHienGanNhat?: string | null;
  soNgayDaQua: number;
  soNgayConLai: number;
  duDieuKienHienLai: boolean;
}

export interface AdminUserItem {
  id: string;
  email: string;
  vaiTro: UserRole;
  hospitalId: string | null;
  laNguoiPheDuyet: boolean;
  trangThai: 'ACTIVE' | 'LOCKED' | 'PENDING_VERIFY';
  tempLocked: boolean;
  createdAt: string;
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
