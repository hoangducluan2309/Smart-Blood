import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Droplets,
  HeartPulse,
  Info,
  MapPin,
  QrCode,
  Radio,
  RotateCcw,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { Alert, Card, StepBadge } from '../components/ui';
import { apiRequest, ApiClientError } from '../lib/api';
import {
  computeEffectiveEventStatus,
  formatEventTimeShort,
  isEventExpired,
} from '../lib/formatters';
import { createNamespaceSocket } from '../lib/socket';
import { filterTv2Events } from '../lib/tv2DataScope';
import type { DonationEvent } from '../types/api';

interface LookupResult {
  isNewDonor: boolean;
  eligible?: boolean;
  message?: string;
  lastDonationDate?: string | null;
  nextEligibleDate?: string | null;
  daysSinceLastDonation?: number | null;
  autoFill?: {
    hoTen?: string;
    ngaySinh?: string;
    gioiTinh?: 'NAM' | 'NU' | 'KHAC';
    soDienThoai?: string;
    diaChi?: string;
    nhomMau?: string | null;
    rhFactor?: string | null;
    laNhomMauHiem?: boolean;
  } | null;
}

interface CheckInTicket {
  checkInId: string;
  stt: number;
  buocHienTai: string;
  trackingToken: string;
  thoiGianCheckIn?: string;
}

function calculateAge(dateStr: string): number {
  if (!dateStr) return 0;
  const birth = new Date(dateStr);
  if (isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age;
}

function getBirthDateBounds() {
  const today = new Date();
  const maxYear = today.getFullYear() - 18;
  const minYear = today.getFullYear() - 60;
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return {
    maxBirthDate: `${maxYear}-${month}-${day}`,
    minBirthDate: `${minYear}-${month}-${day}`,
  };
}

export function PublicCheckInPage() {
  const navigate = useNavigate();
  const { eventId: routeEventId } = useParams();
  const [searchParams] = useSearchParams();

  const { minBirthDate, maxBirthDate } = useMemo(() => getBirthDateBounds(), []);

  // Active event info
  const [eventsList, setEventsList] = useState<DonationEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(
    routeEventId ?? searchParams.get('eventId') ?? '',
  );
  const [currentEvent, setCurrentEvent] = useState<DonationEvent | null>(null);

  // Form states - Step 1: CCCD lookup
  const [cccd, setCccd] = useState('');
  const [lookupDone, setLookupDone] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupResult | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  // Form states - Step 2: Personal info
  const [hoTen, setHoTen] = useState('');
  const [ngaySinh, setNgaySinh] = useState('');
  const [gioiTinh, setGioiTinh] = useState<'NAM' | 'NU' | 'KHAC'>('NAM');
  const [soDienThoai, setSoDienThoai] = useState('');
  const [diaChi, setDiaChi] = useState('');
  const [khaiBaoSucKhoe, setKhaiBaoSucKhoe] = useState(
    'Cảm thấy hoàn toàn khỏe mạnh, không sốt, không ho, không dùng thuốc kháng sinh trong 7 ngày qua',
  );
  const [daDongYXuLyDuLieu, setDaDongYXuLyDuLieu] = useState(true);

  // Submission & Ticket
  const [ticket, setTicket] = useState<CheckInTicket | null>(null);
  const [liveStep, setLiveStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Load public events on mount
  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<DonationEvent[]>('/api/v1/events/public', { auth: false });
        const scopedEvents = filterTv2Events(res.data);
        setEventsList(scopedEvents);

        const matched = scopedEvents.find((e) => e.id === selectedEventId);
        if (matched) {
          setCurrentEvent(matched);
        } else if (scopedEvents.length > 0) {
          const firstOpenActive =
            scopedEvents.find((e) => computeEffectiveEventStatus(e) === 'ACTIVE') ??
            scopedEvents.find((e) => computeEffectiveEventStatus(e) === 'UPCOMING') ??
            scopedEvents[0];
          setSelectedEventId(firstOpenActive.id);
          setCurrentEvent(firstOpenActive);
        }
      } catch {
        // ignore
      }
    })();
  }, [selectedEventId]);

  // Keep currentEvent in sync when selectedEventId changes
  useEffect(() => {
    if (eventsList.length > 0 && selectedEventId) {
      const ev = eventsList.find((e) => e.id === selectedEventId);
      if (ev) setCurrentEvent(ev);
    }
  }, [selectedEventId, eventsList]);

  // Real-time tracking for live step update
  useEffect(() => {
    if (!ticket) return;
    const socket = createNamespaceSocket('/donor', {
      checkInId: ticket.checkInId,
      trackingToken: ticket.trackingToken,
    });
    socket.on('medical:step_updated', (payload: { buocHienTai: string }) => {
      setLiveStep(payload.buocHienTai);
    });
    return () => {
      socket.disconnect();
    };
  }, [ticket]);

  // Age validation
  const donorAge = useMemo(() => calculateAge(ngaySinh), [ngaySinh]);
  const isAgeValid = useMemo(() => {
    if (!ngaySinh) return false;
    return donorAge >= 18 && donorAge <= 60;
  }, [ngaySinh, donorAge]);

  const isCurrentEventExpired = useMemo(
    () => (currentEvent ? isEventExpired(currentEvent, nowMs) : false),
    [currentEvent, nowMs],
  );
  const visibleEvents = useMemo(
    () =>
      eventsList.filter((ev) => {
        const status = computeEffectiveEventStatus(ev, nowMs);
        return status === 'ACTIVE' || status === 'UPCOMING';
      }),
    [eventsList, nowMs],
  );
  const firstOpenEvent = useMemo(
    () =>
      visibleEvents.find((ev) => computeEffectiveEventStatus(ev, nowMs) === 'ACTIVE') ??
      visibleEvents[0] ??
      null,
    [visibleEvents, nowMs],
  );

  // Fast CCCD Lookup
  const handleLookup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isCurrentEventExpired) {
      setError('Chiến dịch hiến máu này đã quá thời gian tiếp nhận, không thể đăng ký thêm.');
      return;
    }
    if (cccd.length !== 12) {
      setError('Số CCCD phải bao gồm đúng 12 chữ số theo quy định.');
      return;
    }

    setLookingUp(true);
    try {
      const res = await apiRequest<LookupResult>('/api/v1/public/checkin/lookup-cccd', {
        method: 'POST',
        body: { cccd: cccd.trim() },
        auth: false,
      });
      setLookupResult(res.data);
      setLookupDone(true);

      // KHI CHƯA CÓ THÔNG TIN SỐ CCCD CŨ TRONG HỆ THỐNG -> CHUYỂN ĐẾN TRANG ĐĂNG KÝ
      if (res.data.isNewDonor) {
        navigate(`/register?cccd=${encodeURIComponent(cccd.trim())}&from=checkin`);
        return;
      }

      if (res.data.autoFill) {
        if (res.data.autoFill.hoTen) setHoTen(res.data.autoFill.hoTen);
        if (res.data.autoFill.ngaySinh) setNgaySinh(res.data.autoFill.ngaySinh);
        if (res.data.autoFill.gioiTinh) setGioiTinh(res.data.autoFill.gioiTinh);
        if (res.data.autoFill.soDienThoai) setSoDienThoai(res.data.autoFill.soDienThoai);
        if (res.data.autoFill.diaChi) setDiaChi(res.data.autoFill.diaChi);
      } else {
        // Clear old autofill if new donor
        setHoTen('');
        setNgaySinh('');
        setGioiTinh('NAM');
        setSoDienThoai('');
        setDiaChi('');
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tra cứu CCCD thất bại');
    } finally {
      setLookingUp(false);
    }
  };

  // Submit check-in
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedEventId) {
      setError('Vui lòng chọn sự kiện hiến máu bạn đang tham gia.');
      return;
    }
    if (currentEvent && isEventExpired(currentEvent, nowMs)) {
      setError('Chiến dịch hiến máu này đã quá thời gian tiếp nhận, không thể đăng ký thêm.');
      return;
    }
    if (!hoTen.trim() || !ngaySinh || !soDienThoai.trim() || !diaChi.trim()) {
      setError('Vui lòng điền đầy đủ họ tên, ngày sinh, số điện thoại và địa chỉ cư trú.');
      return;
    }

    const age = calculateAge(ngaySinh);
    if (age < 18 || age > 60) {
      setError(
        `Người hiến máu phải từ đủ 18 tuổi đến 60 tuổi theo quy định Bộ Y tế (hiện tại ${age} tuổi).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<CheckInTicket>('/api/v1/public/checkin/submit', {
        method: 'POST',
        body: {
          clientRequestId: crypto.randomUUID(),
          eventId: selectedEventId.trim(),
          cccd: cccd.trim(),
          hoTen: hoTen.trim(),
          ngaySinh,
          gioiTinh,
          soDienThoai: soDienThoai.trim(),
          diaChi: diaChi.trim(),
          luongMauDangKy: 350, // Lượng máu mặc định, Bác sĩ sẽ chỉ định lượng thực tế khi khám lâm sàng
          daDongYXuLyDuLieu,
          khaiBaoSucKhoe: khaiBaoSucKhoe.trim(),
        },
        auth: false,
      });
      setTicket(res.data);
      setLiveStep(res.data.buocHienTai);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gửi đăng ký check-in thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setTicket(null);
    setLookupDone(false);
    setLookupResult(null);
    setCccd('');
    setNgaySinh('');
    setHoTen('');
    setSoDienThoai('');
    setDiaChi('');
    setLiveStep(null);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-rose-50/70 via-slate-50 to-slate-100 py-6 px-3.5 sm:px-6">
      <div className="max-w-xl mx-auto">
        {/* MOBILE APP HEADER */}
        <header className="mb-5 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 flex items-center justify-center text-white shadow-md shadow-rose-600/30">
              <Droplets className="h-5 w-5" />
            </div>
            <div>
              <div className="font-extrabold text-slate-900 tracking-tight text-base leading-none">
                SmartBlood Check-In
              </div>
              <div className="text-[11px] text-slate-500 mt-1 font-medium">
                Hội Chữ Thập Đỏ Thành phố Đồng Nai
              </div>
            </div>
          </Link>
          <Link
            to="/login"
            className="text-xs font-semibold text-rose-600 hover:text-rose-700 bg-white border border-rose-200 px-3 py-1.5 rounded-xl shadow-xs"
          >
            Đăng nhập
          </Link>
        </header>

        {/* TICKET SCREEN: Khi đã đăng ký thành công */}
        {ticket ? (
          <div className="space-y-5 animate-in fade-in duration-300">
            {/* VÉ LẤY SỐ THỨ TỰ ĐIỆN TỬ Y TẾ TƯƠI SÁNG */}
            <div className="relative rounded-3xl bg-white text-slate-900 p-6 sm:p-8 shadow-md border-2 border-sky-200 border-t-8 border-t-[#D31820] overflow-hidden text-center">
              <div className="relative z-10">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700 mb-3">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Đăng ký thành công • Đã nhận STT
                </div>

                <h1 className="text-sm uppercase tracking-wider text-[#00558F] font-bold">
                  Số thứ tự khám của bạn
                </h1>

                {/* SỐ STT CỰC LỚN */}
                <div className="text-6xl sm:text-7xl font-black tracking-tight text-[#D31820] my-2 tabular-nums">
                  #{String(ticket.stt).padStart(3, '0')}
                </div>

                {/* THÔNG TIN NGƯỜI HIẾN */}
                <div className="bg-[#F8FAFC] rounded-2xl p-4 my-4 border border-slate-200 text-left space-y-2 text-xs">
                  <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                    <span className="text-slate-500">Người hiến:</span>
                    <span className="font-bold text-slate-900 text-sm uppercase">{hoTen}</span>
                  </div>
                  <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                    <span className="text-slate-500">Số CCCD:</span>
                    <span className="font-mono text-slate-800 font-semibold">
                      {cccd.slice(0, 3)}****{cccd.slice(-3)}
                    </span>
                  </div>
                  <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                    <span className="text-slate-500">Thể tích lấy máu:</span>
                    <span className="font-semibold text-[#D31820]">
                      Bác sĩ chỉ định tại bàn khám lâm sàng
                    </span>
                  </div>
                  {currentEvent && (
                    <div className="flex justify-between items-start pt-1">
                      <span className="text-slate-500 shrink-0">Điểm hiến máu:</span>
                      <span className="font-semibold text-[#00558F] text-right line-clamp-1">
                        {currentEvent.tenSuKien}
                      </span>
                    </div>
                  )}
                </div>

                {/* TRẠNG THÁI TRỰC TIẾP (REALTIME SOCKET) */}
                <div className="rounded-2xl bg-sky-50 border border-sky-200 p-4 text-center">
                  <div className="flex items-center justify-center gap-2 mb-2 text-xs font-bold text-[#00558F]">
                    <Radio className="h-4 w-4 text-[#D31820] animate-pulse" />
                    <span>Tiến trình y tế thời gian thực</span>
                  </div>
                  <div className="inline-block scale-110">
                    <StepBadge step={liveStep ?? ticket.buocHienTai} />
                  </div>
                  <p className="text-[11px] text-slate-600 mt-2">
                    Trạng thái sẽ tự động đổi khi Bác sĩ tại bàn khám cập nhật hồ sơ của bạn.
                  </p>
                </div>
              </div>
            </div>

            {/* HƯỚNG DẪN TIẾP THEO */}
            <Card className="p-5 space-y-3 bg-white text-slate-800 text-xs shadow-sm">
              <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                <HeartPulse className="h-4 w-4 text-rose-600" />
                Hướng dẫn tại điểm hiến máu
              </h3>
              <ol className="list-decimal list-inside space-y-2 text-slate-600 leading-relaxed">
                <li>
                  Vui lòng ngồi chờ tại <strong className="text-slate-900">Khu vực Chờ khám</strong>.
                </li>
                <li>
                  Khi loa thông báo hoặc màn hình TV hiện số{' '}
                  <strong className="text-rose-600 font-bold">
                    #{String(ticket.stt).padStart(3, '0')}
                  </strong>
                  , mời bạn tiến vào Bàn khám lâm sàng.
                </li>
                <li>
                  Xuất trình thẻ <strong className="text-slate-900">CCCD gắn chip</strong> hoặc mã QR này cho cán bộ y tế.
                </li>
              </ol>

              <div className="pt-2 flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={handleReset}
                  className="w-full rounded-xl bg-[#00558F] text-white font-semibold py-2.5 px-4 text-center hover:bg-[#004473] transition cursor-pointer"
                >
                  Đăng ký lượt mới
                </button>
                <Link
                  to="/"
                  className="w-full rounded-xl border border-slate-300 text-slate-700 font-medium py-2.5 px-4 text-center hover:bg-slate-50 transition"
                >
                  Về trang chủ
                </Link>
              </div>
            </Card>
          </div>
        ) : (
          /* MÀN HÌNH FORM CHECK-IN */
          <div className="space-y-4">
            {isCurrentEventExpired && currentEvent && (
              <div className="rounded-xl border border-slate-300 bg-slate-100 p-4 text-xs text-slate-700 space-y-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5 text-sm">
                  <Clock className="h-4 w-4 text-slate-500 shrink-0" />
                  Sự kiện đã quá thời gian đăng ký
                </div>
                <p className="leading-relaxed">
                  Chiến dịch <strong>{currentEvent.tenSuKien}</strong> đã kết thúc lúc{' '}
                  <strong>{formatEventTimeShort(currentEvent.gioKetThuc)}</strong> ngày{' '}
                  <strong>{currentEvent.ngayToChuc?.slice(0, 10)}</strong> nên không còn nhận đăng ký mới.
                </p>
                {firstOpenEvent && firstOpenEvent.id !== currentEvent.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEventId(firstOpenEvent.id);
                      setCurrentEvent(firstOpenEvent);
                      setError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Chuyển sang sự kiện đang mở: {firstOpenEvent.tenSuKien}
                  </button>
                )}
              </div>
            )}
            {error && <Alert tone="error" message={error} />}

            {/* BƯỚC 1: TRA CỨU CCCD (MÀN HÌNH ĐẦU TIÊN) */}
            <Card
              className={`p-5 space-y-4 shadow-sm border-slate-200 bg-white transition ${
                isCurrentEventExpired ? 'opacity-50 grayscale-[40%] pointer-events-none select-none' : ''
              }`}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-xs shadow-xs">
                    1
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Tra cứu CCCD người hiến máu
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Nhập số thẻ CCCD để tự động kiểm tra điều kiện y tế &amp; điền thông tin
                    </p>
                  </div>
                </div>

                {lookupDone && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg transition cursor-pointer"
                    title="Đổi số CCCD khác"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Đổi CCCD
                  </button>
                )}
              </div>

              <form onSubmit={handleLookup} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số thẻ Căn cước công dân (CCCD) <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={12}
                      disabled={lookingUp || (lookupDone && lookupResult?.eligible)}
                      placeholder="Nhập 12 chữ số CCCD gắn chip"
                      value={cccd}
                      onChange={(e) => setCccd(e.target.value.replace(/\D/g, ''))}
                      className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base font-mono font-bold tracking-wider text-slate-900 focus:ring-2 focus:ring-rose-500 focus:border-rose-500 transition disabled:bg-slate-100 disabled:text-slate-600"
                    />
                    {cccd.length === 12 && (
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-600 font-bold text-xs bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        12/12 số
                      </span>
                    )}
                  </div>
                </div>

                {!lookupDone && (
                  <button
                    type="submit"
                    disabled={lookingUp || cccd.length !== 12 || isCurrentEventExpired}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#00558F] text-white font-bold py-3 px-4 text-xs sm:text-sm hover:bg-[#004473] disabled:opacity-50 transition cursor-pointer shadow-xs"
                  >
                    <Search className="h-4 w-4" />
                    {lookingUp ? 'Đang tra cứu dữ liệu Database...' : 'Tra cứu thông tin tự động'}
                  </button>
                )}
              </form>

              {/* KẾT QUẢ TRA CỨU CCCD */}
              {lookupDone && lookupResult && (
                <div className="pt-2 animate-in fade-in duration-200">
                  {!lookupResult.eligible ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                      <div className="font-bold flex items-center gap-1.5 text-amber-800 text-sm">
                        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                        Chưa đủ điều kiện tham gia hiến máu
                      </div>
                      <p className="leading-relaxed">
                        {lookupResult.message ??
                          'Theo Thông tư 26/2013/TT-BYT, khoảng cách tối thiểu giữa 2 lần hiến máu toàn phần là 84 ngày.'}
                      </p>
                      {lookupResult.lastDonationDate && (
                        <div className="text-[11px] text-amber-800 border-t border-amber-200/80 pt-2 grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-amber-600">Lần hiến gần nhất:</span>{' '}
                            <strong>{lookupResult.lastDonationDate}</strong>
                          </div>
                          <div>
                            <span className="text-amber-600">Đã qua:</span>{' '}
                            <strong>{lookupResult.daysSinceLastDonation ?? 0} ngày</strong>
                          </div>
                        </div>
                      )}
                      {lookupResult.nextEligibleDate && (
                        <p className="font-bold text-amber-950 mt-1 bg-amber-100/80 p-2 rounded-lg">
                          📅 Ngày bạn có thể hiến máu lần tiếp theo: {lookupResult.nextEligibleDate}
                        </p>
                      )}
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={handleReset}
                          className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition"
                        >
                          Tra cứu số CCCD khác
                        </button>
                      </div>
                    </div>
                  ) : lookupResult.isNewDonor ? (
                    <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-xs text-sky-900 space-y-3">
                      <div className="font-bold flex items-center gap-1.5 text-sky-950 text-sm">
                        <UserPlus className="h-4 w-4 shrink-0 text-sky-600" />
                        Chưa có thông tin số CCCD trong hệ thống
                      </div>
                      <p className="leading-relaxed text-sky-800">
                        Số CCCD <strong>{cccd}</strong> chưa có hồ sơ người hiến trong hệ thống. Vui lòng hoàn tất đăng ký tài khoản để tiếp tục.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/register?cccd=${encodeURIComponent(cccd.trim())}&from=checkin`)
                        }
                        className="w-full py-2.5 px-4 text-xs font-bold rounded-xl bg-sky-600 text-white hover:bg-sky-700 transition cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                      >
                        <span>Chuyển đến trang Đăng ký tài khoản</span>
                        <span>→</span>
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3.5 text-xs text-emerald-900 flex items-start gap-2.5">
                      <Sparkles className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="space-y-0.5">
                        <div className="font-extrabold text-emerald-800 text-sm">
                          Đã nhận diện thông tin — Đủ điều kiện hiến máu!
                        </div>
                        <p className="text-[11px] text-emerald-700 leading-relaxed">
                          Hệ thống đã tự động lấy các thông tin có sẵn trong Database. Vui lòng kiểm tra và xác nhận lấy số thứ tự bên dưới.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* SỔ RA KHI TRA CỨU XONG, ĐỦ ĐIỀU KIỆN VÀ ĐÃ CÓ THÔNG TIN CŨ */}
            {lookupDone && lookupResult?.eligible && !lookupResult.isNewDonor && (
              <form onSubmit={handleSubmit} className="space-y-4 animate-in fade-in duration-300">
                {/* 1. MỤC NGÀY HỘI HIẾN MÁU (SỔ RA SAU KHI TRA CỨU) */}
                <Card className="p-4 sm:p-5 border-rose-200/90 bg-gradient-to-br from-white to-rose-50/40 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2 border-b border-rose-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-rose-600" />
                      <span className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                        Chọn ngày hội hiến máu
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
                      Đang tiếp nhận
                    </span>
                  </div>

                  {/* Dropdown chọn ngày hội */}
                  {visibleEvents.length > 0 ? (
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                        Sự kiện tiếp nhận <span className="text-rose-600">*</span>:
                      </label>
                      <select
                        value={selectedEventId}
                        onChange={(e) => setSelectedEventId(e.target.value)}
                        className="w-full text-xs sm:text-sm rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-bold text-slate-800 focus:ring-2 focus:ring-rose-500 focus:border-rose-500 transition"
                      >
                        {visibleEvents.map((ev) => {
                          const status = computeEffectiveEventStatus(ev, nowMs);
                          return (
                            <option key={ev.id} value={ev.id}>
                              {ev.tenSuKien} ({ev.diaDiem}) —{' '}
                              {status === 'ACTIVE' ? 'Đang diễn ra' : 'Sắp diễn ra'}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Hiện chưa có chiến dịch hiến máu nào đang diễn ra hoặc sắp diễn ra.
                    </div>
                  )}

                  {/* Thông tin chi tiết sự kiện đã chọn */}
                  {currentEvent && (
                    <div className="pt-2 text-xs text-slate-600 grid sm:grid-cols-2 gap-2 bg-white/70 p-3 rounded-xl border border-rose-100/80">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                        <span>
                          {currentEvent.gioBatDau?.slice(0, 5)} - {currentEvent.gioKetThuc?.slice(0, 5)} • {currentEvent.ngayToChuc?.slice(0, 10)}
                        </span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" />
                        <span className="line-clamp-1">{currentEvent.diaDiem}</span>
                      </div>
                    </div>
                  )}
                </Card>

                {/* 2. THÔNG TIN CÁ NHÂN NGƯỜI HIẾN */}
                <Card className="p-5 space-y-4 shadow-sm border-slate-200 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-xs shadow-xs">
                        2
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 text-sm">
                          {!lookupResult.isNewDonor
                            ? 'Thông tin người hiến có sẵn'
                            : 'Thông tin cá nhân người hiến'}
                        </h3>
                        <p className="text-[11px] text-slate-500">
                          {!lookupResult.isNewDonor
                            ? 'Dữ liệu đã tự động điền từ Database'
                            : 'Vui lòng hoàn tất thông tin (yêu cầu từ 18 - 60 tuổi)'}
                        </p>
                      </div>
                    </div>

                    {!lookupResult.isNewDonor && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                        <UserCheck className="h-3.5 w-3.5" />
                        Người hiến cũ
                      </span>
                    )}
                  </div>

                  <div className="space-y-3.5">
                    {/* Họ và tên */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Họ và tên <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="NGUYỄN VĂN AN"
                        value={hoTen}
                        onChange={(e) => setHoTen(e.target.value.toUpperCase())}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-rose-500 focus:border-rose-500 uppercase transition"
                      />
                    </div>

                    {/* Ngày sinh & Độ tuổi (18 - 60) */}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-slate-700">
                            Ngày sinh <span className="text-rose-600">*</span>
                          </label>
                          {ngaySinh && (
                            <span
                              className={`text-[11px] font-bold px-1.5 py-0.2 rounded ${
                                isAgeValid
                                  ? 'text-emerald-700 bg-emerald-50'
                                  : 'text-rose-700 bg-rose-50'
                              }`}
                            >
                              {donorAge} tuổi
                            </span>
                          )}
                        </div>
                        <input
                          type="date"
                          required
                          min={minBirthDate}
                          max={maxBirthDate}
                          value={ngaySinh}
                          onChange={(e) => setNgaySinh(e.target.value)}
                          className={`w-full rounded-xl border px-3.5 py-2.5 text-sm focus:ring-2 focus:border-rose-500 transition ${
                            ngaySinh && !isAgeValid
                              ? 'border-rose-400 bg-rose-50/50 focus:ring-rose-400'
                              : 'border-slate-300 focus:ring-rose-500'
                          }`}
                        />
                        <div className="mt-1 flex items-start gap-1 text-[11px] text-slate-500">
                          <Info className="h-3 w-3 shrink-0 mt-0.5 text-slate-400" />
                          <span>Quy định Bộ Y tế: Phải từ đủ 18 tuổi đến 60 tuổi.</span>
                        </div>
                        {ngaySinh && !isAgeValid && (
                          <div className="mt-1 text-[11px] font-bold text-rose-600 flex items-center gap-1">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {donorAge < 18
                              ? `Bạn hiện ${donorAge} tuổi (chưa đủ 18 tuổi để hiến máu).`
                              : `Bạn hiện ${donorAge} tuổi (đã quá độ tuổi 60 theo quy định).`}
                          </div>
                        )}
                      </div>

                      {/* Giới tính */}
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Giới tính <span className="text-rose-600">*</span>
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          {(['NAM', 'NU', 'KHAC'] as const).map((gt) => (
                            <button
                              key={gt}
                              type="button"
                              onClick={() => setGioiTinh(gt)}
                              className={`py-2 px-2 rounded-xl text-xs font-bold transition border cursor-pointer ${
                                gioiTinh === gt
                                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {gt === 'NAM' ? 'Nam' : gt === 'NU' ? 'Nữ' : 'Khác'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Số điện thoại & Nhóm máu có sẵn */}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Số điện thoại <span className="text-rose-600">*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          placeholder="0912345678"
                          value={soDienThoai}
                          onChange={(e) => setSoDienThoai(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-rose-500 focus:border-rose-500 transition"
                        />
                      </div>

                      {lookupResult.autoFill?.nhomMau ? (
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Nhóm máu đã ghi nhận:
                          </label>
                          <div className="flex items-center gap-2 py-2 px-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                            <Droplets className="h-4 w-4 text-rose-600" />
                            <span>
                              Nhóm máu: {lookupResult.autoFill.nhomMau}
                              {lookupResult.autoFill.rhFactor || '+'}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {/* Địa chỉ cư trú */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Địa chỉ cư trú <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh thành"
                        value={diaChi}
                        onChange={(e) => setDiaChi(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:ring-2 focus:ring-rose-500 focus:border-rose-500 transition"
                      />
                    </div>
                  </div>
                </Card>

                {/* 3. KHAI BÁO SỨC KHỎE NHANH & CAM KẾT */}
                <Card className="p-5 space-y-4 shadow-sm border-slate-200 bg-white">
                  <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
                    <div className="h-8 w-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold text-xs shadow-xs">
                      3
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">
                        Khai báo sức khỏe &amp; Cam kết
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Xác nhận điều kiện an toàn y tế cơ bản trước khi hiến
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-xs text-slate-700">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>Tôi cảm thấy hoàn toàn khỏe mạnh, không có dấu hiệu sốt, ho hoặc đau họng.</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>Đã ngủ đủ giấc (ít nhất 6 tiếng), không uống rượu bia trong vòng 24 giờ qua.</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>Không mắc các bệnh lây nhiễm qua đường máu (HIV, Viêm gan B, Viêm gan C, Giang mai).</span>
                      </div>
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>Nữ giới: Không đang trong chu kỳ kinh nguyệt, không mang thai hoặc cho con bú.</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Ghi chú sức khỏe bổ sung (nếu có):
                      </label>
                      <input
                        type="text"
                        value={khaiBaoSucKhoe}
                        onChange={(e) => setKhaiBaoSucKhoe(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs"
                      />
                    </div>

                    <label className="flex items-start gap-2.5 text-xs text-slate-700 p-2.5 rounded-xl bg-rose-50/60 border border-rose-200/80 cursor-pointer">
                      <input
                        type="checkbox"
                        required
                        checked={daDongYXuLyDuLieu}
                        onChange={(e) => setDaDongYXuLyDuLieu(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                      <span className="leading-relaxed">
                        Tôi tự nguyện tham gia hiến máu nhân đạo và đồng ý cho SmartBlood &amp; Hội Chữ Thập Đỏ Thành phố Đồng Nai xử lý dữ liệu phục vụ quy trình y tế.
                      </span>
                    </label>
                  </div>

                  {/* NÚT SUBMIT LẤY SỐ THỨ TỰ */}
                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={submitting || !isAgeValid || isCurrentEventExpired}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-rose-600 to-rose-700 text-white font-extrabold py-3.5 px-6 text-sm hover:from-rose-700 hover:to-rose-800 shadow-lg shadow-rose-600/30 transition disabled:opacity-50 cursor-pointer"
                    >
                      <QrCode className="h-4 w-4" />
                      {submitting
                        ? 'Đang cấp số thứ tự...'
                        : !lookupResult.isNewDonor
                          ? 'XÁC NHẬN LẤY SỐ THỨ TỰ'
                          : 'XÁC NHẬN & LẤY SỐ THỨ TỰ'}
                    </button>
                    {!isAgeValid && ngaySinh && (
                      <p className="text-[11px] text-center text-rose-600 font-semibold mt-2">
                        * Bạn cần trong độ tuổi từ 18 đến 60 tuổi để có thể nhận số thứ tự hiến máu.
                      </p>
                    )}
                  </div>
                </Card>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
