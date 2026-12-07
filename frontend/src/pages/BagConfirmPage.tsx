import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  Droplets,
  FlaskConical,
  LogIn,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Thermometer,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { formatDateTimeVi } from '../lib/formatters';
import { createNamespaceSocket } from '../lib/socket';
import type {
  BloodBagLookupDetail,
  BloodType,
  HospitalItem,
  RhFactor,
} from '../types/api';

function formatStatusLabel(status: string, buocHienTai?: string | null): {
  label: string;
  tone: 'emerald' | 'amber' | 'blue' | 'red' | 'slate';
} {
  switch (status) {
    case 'IN_TRANSIT':
      return { label: 'Đang vận chuyển — Chờ bệnh viện xác nhận', tone: 'amber' };
    case 'HOSPITAL_RECEIVED':
      return { label: 'Đã xác nhận tiếp nhận tại bệnh viện', tone: 'emerald' };
    case 'IN_STOCK':
      return { label: 'Đang lưu kho Hội Chữ Thập Đỏ', tone: 'blue' };
    case 'QUARANTINE':
      return { label: 'Kho cách ly (chờ hoàn tất xét nghiệm)', tone: 'slate' };
    case 'PENDING_COLLECTION': {
      const stepLabel =
        buocHienTai === 'CHO_KHAM'
          ? 'Chờ khám lâm sàng'
          : buocHienTai === 'CHO_XET_NGHIEM'
            ? 'Chờ xét nghiệm nhanh'
            : buocHienTai === 'CHO_LAY_MAU'
              ? 'Đang ở bàn lấy máu (chưa đóng túi)'
              : buocHienTai === 'TAM_HOAN'
                ? 'Tạm hoãn hiến máu'
                : 'Chưa hoàn tất lấy máu';
      return { label: `Tem sơ bộ — ${stepLabel}`, tone: 'red' };
    }
    case 'DISCARDED':
      return { label: 'Đã hủy bỏ', tone: 'red' };
    case 'EXPIRED':
      return { label: 'Hết hạn sử dụng', tone: 'red' };
    default:
      return { label: status, tone: 'slate' };
  }
}

function formatTestResult(val?: string | null, screeningPassed?: boolean): string {
  if (val === 'AM_TINH') return 'Âm tính';
  if (val === 'DUONG_TINH') return 'Dương tính';
  if (screeningPassed) return 'Âm tính (Đạt sàng lọc)';
  if (!val) return 'Chưa có';
  return val;
}

export function BagConfirmPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const scanCode = (searchParams.get('scan') ?? '').trim();

  const [manualCode, setManualCode] = useState(scanCode);
  const [bagDetail, setBagDetail] = useState<BloodBagLookupDetail | null>(null);
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedHospitalId, setSelectedHospitalId] = useState('');
  const [tempRecorded, setTempRecorded] = useState(4);
  const [xacNhanNhomMau, setXacNhanNhomMau] = useState<BloodType>('O');
  const [xacNhanRh, setXacNhanRh] = useState<RhFactor>('+');
  const [editingVerification, setEditingVerification] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const canConfirmReceive = user?.vaiTro === 'HOSPITAL_STAFF' || user?.vaiTro === 'ADMIN';

  const loadLookup = useCallback(
    async (codeToLoad: string) => {
      const trimmed = codeToLoad.trim();
      if (!trimmed) {
        setBagDetail(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [bagRes, hospRes] = await Promise.all([
          apiRequest<BloodBagLookupDetail>(
            `/api/v1/hospital/blood-bag/lookup/${encodeURIComponent(trimmed)}`,
          ),
          apiRequest<HospitalItem[]>('/api/v1/hospital/hospitals'),
        ]);
        const detail = bagRes.data;
        const hospList = hospRes.data ?? [];
        setBagDetail(detail);
        setHospitals(hospList);
        if (detail.nhomMau) setXacNhanNhomMau(detail.nhomMau);
        if (detail.rhFactor) setXacNhanRh(detail.rhFactor);
        setSelectedHospitalId(
          user?.hospitalId ||
            detail.destinationHospitalId ||
            hospList[0]?.id ||
            '',
        );
      } catch (err) {
        setBagDetail(null);
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Không thể tra cứu thông tin túi máu.',
        );
      } finally {
        setLoading(false);
      }
    },
    [user?.hospitalId],
  );

  useEffect(() => {
    setManualCode(scanCode);
    setSuccessMsg(null);
    if (scanCode) {
      void loadLookup(scanCode);
    }
  }, [scanCode, loadLookup]);

  useEffect(() => {
    const activeCode = (bagDetail?.maVachTuiMau || scanCode).trim();
    if (!activeCode || !user) return;
    const hospitalSocket = createNamespaceSocket('/hospital');
    hospitalSocket.on('hospital:bag_received', (payload?: { maVachTuiMau?: string }) => {
      if (
        !payload?.maVachTuiMau ||
        payload.maVachTuiMau.toLowerCase() === activeCode.toLowerCase()
      ) {
        void loadLookup(activeCode);
      }
    });
    return () => {
      hospitalSocket.disconnect();
    };
  }, [bagDetail?.maVachTuiMau, scanCode, user, loadLookup]);

  const isBloodMatch =
    !bagDetail?.nhomMau ||
    !bagDetail?.rhFactor ||
    (xacNhanNhomMau === bagDetail.nhomMau && xacNhanRh === bagDetail.rhFactor);

  const resolvedHospitalName =
    hospitals.find((h) => h.id === (user?.hospitalId || selectedHospitalId))?.tenBenhVien ||
    bagDetail?.destinationHospitalName ||
    'Bệnh viện tiếp nhận';

  const handleConfirmArrival = async () => {
    if (!bagDetail) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        maVachTuiMau: string;
        tenBenhVien: string;
        thoiGianTiepNhan: string;
      }>('/api/v1/hospital/verify-and-receive', {
        method: 'POST',
        body: {
          bagCode: bagDetail.maVachTuiMau,
          temperatureRecorded: Number.isFinite(tempRecorded) ? tempRecorded : 4,
          nhomMauXacNhan: xacNhanNhomMau,
          rhFactorXacNhan: xacNhanRh,
        },
      });
      setSuccessMsg(
        res.message ||
          `Đã xác nhận túi máu ${bagDetail.maVachTuiMau} tới ${res.data.tenBenhVien} thành công!`,
      );
      await loadLookup(bagDetail.maVachTuiMau);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể xác nhận túi máu tới bệnh viện.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = () => {
    const redirectTarget = `/app/confirm-bag${scanCode ? `?scan=${encodeURIComponent(scanCode)}` : ''}`;
    logout();
    navigate(`/login?redirect=${encodeURIComponent(redirectTarget)}`, { replace: true });
  };

  const statusMeta = bagDetail ? formatStatusLabel(bagDetail.trangThai, bagDetail.buocHienTai) : null;
  const isBagCollected = bagDetail?.bagExists !== false && bagDetail?.trangThai !== 'PENDING_COLLECTION';
  const canSubmitNow =
    Boolean(bagDetail) &&
    isBagCollected &&
    bagDetail?.trangThai === 'IN_TRANSIT' &&
    canConfirmReceive &&
    isBloodMatch;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-10">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/app/hospital"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Về trang Điều phối &amp; Bệnh viện
        </Link>
        {user && (
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span>
              Tài khoản: <strong className="text-slate-900">{user.email}</strong>
            </span>
            <button
              type="button"
              onClick={handleSwitchAccount}
              className="text-rose-600 font-semibold hover:underline cursor-pointer"
            >
              Đổi tài khoản
            </button>
          </div>
        )}
      </div>

      {/* Main Confirmation Header Card */}
      <Card className="p-5 sm:p-6 border-t-4 border-t-emerald-600 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-100 p-2.5 text-emerald-700 shrink-0">
              <PackageCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Xác nhận Túi Máu Đã Tới Bệnh Viện
              </h1>
              <p className="text-xs text-slate-500">
                Thông tin định danh, nguồn gốc hiến máu và kiểm tra đối chứng được tải tự động từ mã QR
              </p>
            </div>
          </div>
          {statusMeta && <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>}
        </div>

        {/* Manual fallback search bar if user opens without ?scan= */}
        {!scanCode && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadLookup(manualCode);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="Nhập mã túi máu (VD: BAG-2026-...)"
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm font-mono font-bold"
            />
            <button
              type="submit"
              disabled={loading || !manualCode.trim()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Đang tải...' : 'Tra cứu'}
            </button>
          </form>
        )}

        {error && <Alert tone="error" message={error} />}
        {successMsg && <Alert tone="success" message={successMsg} />}

        {loading && (
          <div className="py-10 text-center text-sm font-medium text-slate-500">
            Đang tải đầy đủ hồ sơ túi máu...
          </div>
        )}

        {!loading && bagDetail && (
          <div className="space-y-4">
            {/* Hero Bag Summary */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Mã túi máu / Barcode
                </div>
                <div className="font-mono text-sm sm:text-base font-black text-slate-900 break-all">
                  {bagDetail.maVachTuiMau}
                </div>
                {bagDetail.stt ? (
                  <div className="text-xs text-slate-600">
                    STT đăng ký: <strong className="text-rose-700 font-mono">#{String(bagDetail.stt).padStart(3, '0')}</strong>
                  </div>
                ) : null}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {bagDetail.bloodGroupKnown !== false && bagDetail.nhomMau && bagDetail.rhFactor ? (
                  <div className="text-center rounded-xl border border-rose-200 bg-white px-4 py-2 shadow-2xs">
                    <div className="text-[10px] font-bold uppercase text-slate-400">Nhóm máu</div>
                    <div className="mt-0.5">
                      <BloodGroupPill group={bagDetail.nhomMau} rh={bagDetail.rhFactor} />
                    </div>
                  </div>
                ) : (
                  <Badge tone="slate">Chưa định danh nhóm máu</Badge>
                )}
                <div className="text-center rounded-xl border border-emerald-200 bg-white px-4 py-2 shadow-2xs">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Thể tích</div>
                  <div className="text-base font-black text-emerald-700">{bagDetail.theTich} ml</div>
                </div>
              </div>
            </div>

            {/* Section Grid: Bag + Screening + Donor + Dispatch */}
            <div className="grid sm:grid-cols-2 gap-3.5">
              {/* Storage & Dates */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 border-b border-slate-100 pb-1.5">
                  <CalendarClock className="h-4 w-4 text-rose-600" />
                  Thông tin bảo quản &amp; Hạn dùng
                </div>
                <div className="grid grid-cols-2 gap-y-1.5 text-slate-600">
                  <span>Ngày lấy máu:</span>
                  <strong className="text-slate-900 text-right">{formatDateTimeVi(bagDetail.ngayLayMau)}</strong>
                  <span>Hạn sử dụng (FEFO):</span>
                  <strong className="text-rose-600 text-right">
                    {bagDetail.ngayHetHan ? bagDetail.ngayHetHan.slice(0, 10) : '—'}
                    {typeof bagDetail.daysRemaining === 'number' ? ` (còn ${bagDetail.daysRemaining} ngày)` : ''}
                  </strong>
                  <span>Vị trí kho lạnh:</span>
                  <strong className="text-slate-900 text-right">{bagDetail.viTriKhoLanh || '—'}</strong>
                </div>
              </div>

              {/* Lab Screening */}
              {(() => {
                const screeningPassed =
                  bagDetail.ketQuaSangLoc === 'DAT' ||
                  (bagDetail.hbsagTest === 'AM_TINH' &&
                    bagDetail.hcvTest === 'AM_TINH' &&
                    bagDetail.hivTest === 'AM_TINH');
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-slate-800">
                        <FlaskConical className="h-4 w-4 text-blue-600" />
                        Kết quả sàng lọc y tế
                      </div>
                      {screeningPassed && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Đạt chuẩn (DAT)
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-y-1.5 text-slate-600">
                      <span>Hemoglobin (Hb):</span>
                      <strong className="text-slate-900 text-right">
                        {bagDetail.hemoglobin != null
                          ? `${bagDetail.hemoglobin} g/dL`
                          : screeningPassed
                            ? 'Đạt chuẩn'
                            : 'Chưa có'}
                      </strong>
                      <span>HBsAg / Viêm gan B:</span>
                      <strong className="text-emerald-700 text-right">
                        {formatTestResult(bagDetail.hbsagTest, screeningPassed)}
                      </strong>
                      <span>HCV / Viêm gan C:</span>
                      <strong className="text-emerald-700 text-right">
                        {formatTestResult(bagDetail.hcvTest, screeningPassed)}
                      </strong>
                      <span>HIV sàng lọc:</span>
                      <strong className="text-emerald-700 text-right">
                        {formatTestResult(bagDetail.hivTest, screeningPassed)}
                      </strong>
                    </div>
                  </div>
                );
              })()}

              {/* Donor & Event Info */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 border-b border-slate-100 pb-1.5">
                  <UserCheck className="h-4 w-4 text-emerald-600" />
                  Người hiến &amp; Điểm tiếp nhận
                </div>
                <div className="space-y-1 text-slate-600">
                  <div className="flex justify-between gap-2">
                    <span>Người hiến máu:</span>
                    <strong className="text-slate-900 text-right">
                      {bagDetail.donorName || '—'}
                      {bagDetail.laNhomMauHiem ? ' (Nhóm hiếm)' : ''}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>CCCD / Định danh:</span>
                    <strong className="text-slate-900 font-mono text-right">{bagDetail.donorCccd || '—'}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Chiến dịch:</span>
                    <strong className="text-slate-900 text-right">{bagDetail.eventName || '—'}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-slate-400" />
                      Địa điểm:
                    </span>
                    <strong className="text-slate-900 text-right">{bagDetail.eventLocation || '—'}</strong>
                  </div>
                  {bagDetail.doctorName && (
                    <div className="flex justify-between gap-2">
                      <span>Bác sĩ khám:</span>
                      <strong className="text-slate-900 text-right">{bagDetail.doctorName}</strong>
                    </div>
                  )}
                  {(bagDetail.huyetApTamThu || bagDetail.canNang) && (
                    <div className="flex justify-between gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Activity className="h-3 w-3 text-slate-400" />
                        Sinh hiệu:
                      </span>
                      <strong className="text-slate-900 text-right">
                        {bagDetail.huyetApTamThu}/{bagDetail.huyetApTamTruong} mmHg • {bagDetail.nhipTim} l/p • {bagDetail.canNang} kg
                      </strong>
                    </div>
                  )}
                </div>
              </div>

              {/* Dispatch / Transport Info */}
              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-slate-800 border-b border-slate-100 pb-1.5">
                  <Truck className="h-4 w-4 text-amber-600" />
                  Thông tin xuất kho &amp; Vận chuyển
                </div>
                <div className="space-y-1 text-slate-600">
                  <div className="flex justify-between gap-2">
                    <span>Bệnh viện đích / Nhận:</span>
                    <strong className="text-slate-900 text-right">
                      {bagDetail.destinationHospitalName || 'Chưa xuất kho điều phối'}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Thời gian xuất kho:</span>
                    <strong className="text-slate-900 text-right">
                      {formatDateTimeVi(bagDetail.thoiGianXuatKho)}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Phương tiện / Biển số:</span>
                    <strong className="text-slate-900 font-mono text-right">{bagDetail.bienSoXe || '—'}</strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>SĐT tài xế / Người giao:</span>
                    <strong className="text-slate-900 font-mono text-right">{bagDetail.taiXeHotline || '—'}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Confirmation / Action Area */}
            {bagDetail.trangThai === 'HOSPITAL_RECEIVED' ? (
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 space-y-2">
                <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-sm sm:text-base">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  ĐÃ XÁC NHẬN TÚI MÁU TỚI BỆNH VIỆN THÀNH CÔNG
                </div>
                <div className="grid sm:grid-cols-2 gap-1.5 text-xs text-emerald-900">
                  <div>
                    • <strong>Bệnh viện tiếp nhận:</strong>{' '}
                    {bagDetail.receivedHospitalName || bagDetail.destinationHospitalName || resolvedHospitalName}
                  </div>
                  <div>
                    • <strong>Thời gian xác nhận:</strong> {formatDateTimeVi(bagDetail.thoiGianTiepNhan)}
                  </div>
                  <div>
                    • <strong>Người xác nhận:</strong> {bagDetail.receiverEmail || user?.email || '—'}
                  </div>
                  <div>
                    • <strong>Nhiệt độ bảo quản:</strong> {bagDetail.nhietDoGhiNhan ?? 4}°C
                  </div>
                </div>
              </div>
            ) : !isBagCollected ? (
              <Alert
                tone="warning"
                message={`Tem sơ bộ #${String(bagDetail.stt ?? '').padStart(3, '0')} mới đang ở bước "${statusMeta?.label}" — chưa hoàn tất lấy máu nhập kho, nên chưa thể xác nhận tới bệnh viện.`}
              />
            ) : bagDetail.trangThai !== 'IN_TRANSIT' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-sm">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
                  Túi máu chưa ở trạng thái Đang vận chuyển tới bệnh viện ({bagDetail.trangThai})
                </div>
                <p>
                  Thông tin đầy đủ của túi máu đã hiển thị ở trên. Để xác nhận túi tới bệnh viện, túi cần được Hội Chữ Thập Đỏ xuất kho điều phối sang bệnh viện trước.
                </p>
                <Link
                  to="/app/hospital"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Mở trang Điều phối xuất kho →
                </Link>
              </div>
            ) : !canConfirmReceive ? (
              <div className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900 space-y-2">
                <div className="font-bold flex items-center gap-1.5 text-sm">
                  <LogIn className="h-4 w-4 text-blue-600 shrink-0" />
                  Cần đăng nhập tài khoản Bệnh viện để xác nhận nhập kho
                </div>
                <p>
                  Tài khoản hiện tại (<strong>{user?.email}</strong> — {user?.vaiTro}) chỉ xem được thông tin. Vui lòng đăng nhập bằng tài khoản Bệnh viện tiếp nhận để bấm xác nhận.
                </p>
                <button
                  type="button"
                  onClick={handleSwitchAccount}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Đăng nhập tài khoản Bệnh viện
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
                    <ShieldCheck className="h-5 w-5 text-emerald-600" />
                    Xác nhận tiếp nhận túi máu vào kho bệnh viện
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingVerification((v) => !v)}
                    className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer"
                  >
                    {editingVerification ? 'Thu gọn tùy chỉnh' : 'Chỉnh nhiệt độ / nhóm máu đối chứng'}
                  </button>
                </div>

                {/* Pre-filled read-only summary */}
                <div className="grid sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl border border-emerald-100 bg-white px-3 py-2">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                      Bệnh viện tiếp nhận
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5 truncate">{resolvedHospitalName}</div>
                  </div>
                  <div className="rounded-xl border border-emerald-100 bg-white px-3 py-2">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Droplets className="h-3.5 w-3.5 text-rose-600" />
                      Nhóm máu đối chứng
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">
                      Nhóm {xacNhanNhomMau} {xacNhanRh} {isBloodMatch ? '✓ Khớp hồ sơ' : '⚠ Không khớp'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-100 bg-white px-3 py-2">
                    <div className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5 text-blue-600" />
                      Nhiệt độ bảo quản
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5">{tempRecorded} °C</div>
                  </div>
                </div>

                {editingVerification && (
                  <div className="grid sm:grid-cols-3 gap-2.5 pt-1">
                    {!user?.hospitalId && hospitals.length > 0 && (
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                          Bệnh viện tiếp nhận
                        </label>
                        <select
                          value={selectedHospitalId}
                          onChange={(e) => setSelectedHospitalId(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-semibold"
                        >
                          {hospitals.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.tenBenhVien}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                        Nhóm máu đối chứng
                      </label>
                      <select
                        value={xacNhanNhomMau}
                        onChange={(e) => setXacNhanNhomMau(e.target.value as BloodType)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                      >
                        <option value="O">Nhóm O</option>
                        <option value="A">Nhóm A</option>
                        <option value="B">Nhóm B</option>
                        <option value="AB">Nhóm AB</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                        Yếu tố Rh đối chứng
                      </label>
                      <select
                        value={xacNhanRh}
                        onChange={(e) => setXacNhanRh(e.target.value as RhFactor)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                      >
                        <option value="+">Rh+ (Dương tính)</option>
                        <option value="-">Rh- (Âm tính)</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                        Nhiệt độ (°C)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={tempRecorded}
                        onChange={(e) => setTempRecorded(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                      />
                    </div>
                  </div>
                )}

                {!isBloodMatch && (
                  <Alert
                    tone="error"
                    message={`Nhóm máu đối chứng (${xacNhanNhomMau}${xacNhanRh}) không khớp với hồ sơ túi máu (${bagDetail.nhomMau}${bagDetail.rhFactor})!`}
                  />
                )}

                <button
                  type="button"
                  disabled={submitting || !canSubmitNow}
                  onClick={() => void handleConfirmArrival()}
                  className="w-full rounded-xl bg-emerald-600 py-3.5 text-sm sm:text-base font-extrabold text-white hover:bg-emerald-700 cursor-pointer shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {submitting
                    ? 'Đang xác nhận tiếp nhận...'
                    : 'Xác nhận túi máu đã tới bệnh viện'}
                </button>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
