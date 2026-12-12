import {
  Activity,
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock,
  Droplets,
  Heart,
  Hospital,
  MapPin,
  MonitorPlay,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Footer } from '../components/Footer';
import { HeaderNav } from '../components/HeaderNav';
import { Badge, Card } from '../components/ui';
import { apiRequest } from '../lib/api';
import { computeEffectiveEventStatus, formatEventTimeShort } from '../lib/formatters';
import { filterTv2Events } from '../lib/tv2DataScope';
import type { DonationEvent } from '../types/api';

export function LandingPage() {
  const [events, setEvents] = useState<DonationEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const activeBaseUrl = window.location.origin;

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<DonationEvent[]>('/api/v1/events/public', { auth: false });
        setEvents(filterTv2Events(res.data));
      } catch {
        setEvents([]);
      } finally {
        setLoadingEvents(false);
      }
    })();
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-between">
      {/* HEADER NAVIGATION CHÍNH THỨC */}
      <HeaderNav />

      <main className="max-w-6xl mx-auto px-4 pt-4 md:pt-6 pb-12 space-y-10 flex-1 w-full">
        {/* HERO BANNER Y TẾ TƯƠI SÁNG PHONG CÁCH VIỆN HUYẾT HỌC */}
        <section className="relative overflow-hidden rounded-2xl border border-sky-200 bg-gradient-to-br from-[#EAF3FC] via-white to-[#FFF1F3] shadow-sm">
          {/* Dải trang trí đường cong xanh - đỏ y tế ở góc */}
          <div className="hidden lg:block absolute top-0 right-[41%] bottom-0 w-16 bg-gradient-to-b from-[#00558F] to-[#D31820] opacity-90 -skew-x-12 pointer-events-none" />
          <div className="hidden lg:block absolute top-0 right-[43%] bottom-0 w-3 bg-white/90 -skew-x-12 pointer-events-none" />

          <div className="relative z-10 grid lg:grid-cols-12 items-stretch">
            {/* CỘT TRÁI: THÔNG ĐIỆP CHÍNH, TỔNG ĐÀI & CTA */}
            <div className="lg:col-span-7 p-6 sm:p-8 lg:p-10 flex flex-col justify-between space-y-5">
              <div className="space-y-3.5">
                <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/90 px-3.5 py-1 text-[11px] font-bold text-[#00558F] shadow-2xs">
                  <Activity className="h-3.5 w-3.5 text-[#D31820]" />
                  <span>Hệ thống Điều phối Máu Thông minh — Hội Chữ Thập Đỏ Thành phố Đồng Nai</span>
                </div>

                <h1 className="text-2xl sm:text-3xl lg:text-[36px] font-extrabold tracking-tight leading-[1.18] text-[#00558F] uppercase">
                  Hiến máu nhân đạo
                  <br />
                  <span className="text-[#D31820]">Trao giọt hồng — Cứu sự sống</span>
                </h1>

                <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                  Kết nối trực tiếp Người hiến tình nguyện, Hội Chữ Thập Đỏ và các Bệnh viện tại
                  Thành phố Đồng Nai. Quy trình y khoa 4 bước chuẩn Bộ Y tế, minh bạch và kiểm tra
                  chu kỳ 84 ngày tự động.
                </p>

                {/* KHỐI TỔNG ĐÀI & WEBSITE NỔI BẬT GIỐNG BANNER MẪU */}
                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  <div className="rounded-xl border border-rose-200 bg-white p-3 shadow-2xs">
                    <div className="text-[11px] font-bold text-[#00558F]">
                      • Tổng đài hỗ trợ hiến máu &amp; cấp cứu:
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      7h30–12h00 &amp; 13h30–17h00 (T2 – T7)
                    </div>
                    <a
                      href="tel:19006868"
                      className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#D31820] px-3.5 py-1.5 text-sm font-extrabold text-white hover:bg-[#B8141B] transition"
                    >
                      <Phone className="h-4 w-4" />
                      <span>1900 6868</span>
                    </a>
                  </div>

                  <div className="rounded-xl border border-sky-200 bg-white p-3 shadow-2xs">
                    <div className="text-[11px] font-bold text-[#00558F]">
                      • Cổng đăng ký trực tuyến 24/7:
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Quét QR lấy số thứ tự nhanh tại điểm hiến
                    </div>
                    <a
                      href="#campaigns"
                      className="mt-2 inline-flex items-center gap-2 rounded-lg bg-[#00558F] px-3.5 py-1.5 text-sm font-extrabold text-white hover:bg-[#004473] transition"
                    >
                      <QrCode className="h-4 w-4" />
                      <span>smartblood.vn</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* CÁC NÚT THAO TÁC CHÍNH */}
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <a
                  href="#campaigns"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D31820] text-white px-4 py-2.5 text-xs sm:text-[13px] font-bold hover:bg-[#B8141B] shadow-xs transition whitespace-nowrap"
                >
                  <QrCode className="h-4 w-4" />
                  Quét mã QR chiến dịch
                </a>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00558F] px-4 py-2.5 text-xs sm:text-[13px] font-bold text-white hover:bg-[#004473] shadow-xs transition whitespace-nowrap"
                >
                  <UserPlus className="h-4 w-4" />
                  Đăng ký người hiến máu
                </Link>
                <Link
                  to="/guidelines"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-300 px-3.5 py-2.5 text-xs sm:text-[13px] font-bold text-slate-700 hover:border-[#00558F] hover:text-[#00558F] transition whitespace-nowrap"
                >
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Tiêu chuẩn y tế
                </Link>
              </div>
            </div>

            {/* CỘT PHẢI: HÌNH ẢNH BÁC SĨ TƯ VẤN & 4 CHỈ SỐ TIN CẬY */}
            <div className="lg:col-span-5 relative flex flex-col justify-between bg-sky-50/60">
              <div className="relative h-64 sm:h-72 lg:h-full min-h-[280px] overflow-hidden">
                <img
                  src="/images/hero-blood-donation.jpg"
                  alt="Bác sĩ tư vấn sàng lọc sức khỏe cho người hiến máu tình nguyện"
                  decoding="async"
                  fetchPriority="high"
                  className="h-full w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#00558F]/80 via-transparent to-transparent" />
                <div className="absolute bottom-3 left-3 right-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                  <div className="rounded-lg bg-white/95 backdrop-blur-xs px-3 py-2 border border-white shadow-xs">
                    <div className="text-sm font-extrabold text-[#D31820]">84 Ngày</div>
                    <div className="text-[10px] font-semibold text-slate-600">Chu kỳ y tế an toàn</div>
                  </div>
                  <div className="rounded-lg bg-white/95 backdrop-blur-xs px-3 py-2 border border-white shadow-xs">
                    <div className="text-sm font-extrabold text-[#00558F]">8 Nhóm</div>
                    <div className="text-[10px] font-semibold text-slate-600">Quản lý ABO / Rh±</div>
                  </div>
                  <div className="rounded-lg bg-white/95 backdrop-blur-xs px-3 py-2 border border-white shadow-xs">
                    <div className="text-sm font-extrabold text-emerald-700">100% QR</div>
                    <div className="text-[10px] font-semibold text-slate-600">Chứng nhận điện tử</div>
                  </div>
                  <div className="rounded-lg bg-white/95 backdrop-blur-xs px-3 py-2 border border-white shadow-xs">
                    <div className="text-sm font-extrabold text-[#D31820]">24/7 SOS</div>
                    <div className="text-[10px] font-semibold text-slate-600">Cấp cứu máu 115</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* THANH DỊCH VỤ NHANH KIỂU CỔNG THÔNG TIN Y TẾ (4 THẺ NỔI BẬT) */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Link
            to="/register"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-[#D31820] transition group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-[#D31820] shrink-0">
                <CalendarDays className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase text-[#00558F] group-hover:text-[#D31820] truncate">
                  Lịch hiến máu
                </div>
                <div className="text-[11px] text-slate-500 truncate">Tạo tài khoản &amp; đặt lịch</div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#D31820] px-3 py-1 text-[11px] font-bold text-white">
              Đăng ký
            </span>
          </Link>

          <Link
            to="/checkin"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-[#D31820] transition group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-[#D31820] shrink-0">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase text-[#00558F] group-hover:text-[#D31820] truncate">
                  Check-in QR
                </div>
                <div className="text-[11px] text-slate-500 truncate">Tra cứu CCCD 84 ngày</div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#D31820] px-3 py-1 text-[11px] font-bold text-white">
              Check-in
            </span>
          </Link>

          <Link
            to="/display"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-[#00558F] transition group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center text-[#00558F] shrink-0">
                <MonitorPlay className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase text-[#00558F] truncate">
                  Bảng hàng đợi
                </div>
                <div className="text-[11px] text-slate-500 truncate">Theo dõi STT real-time</div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#00558F] px-3 py-1 text-[11px] font-bold text-white">
              Mở TV
            </span>
          </Link>

          <Link
            to="/guidelines"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs hover:border-[#00558F] transition group"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-full bg-sky-50 border border-sky-200 flex items-center justify-center text-[#00558F] shrink-0">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold uppercase text-[#00558F] truncate">
                  Quy chuẩn y tế
                </div>
                <div className="text-[11px] text-slate-500 truncate">Thông tư 26/2013/TT-BYT</div>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-[#00558F] px-3 py-1 text-[11px] font-bold text-white">
              Xem ngay
            </span>
          </Link>
        </section>

        {/* SECTION 1: CHIẾN DỊCH HIẾN MÁU & MÃ QR ĐĂNG KÝ (#campaigns) */}
        <section id="campaigns" className="space-y-6 scroll-mt-24">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-600">
                <QrCode className="h-4 w-4" />
                Chiến dịch &amp; Mã QR Check-in
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
                Điểm hiến máu đang mở &amp; Mã QR chiến dịch
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Quét mã QR bằng Camera điện thoại hoặc Zalo để check-in và lấy số thứ tự trực tuyến
              </p>
            </div>
            <Link
              to="/checkin"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-4 py-2 text-xs font-bold transition"
            >
              <QrCode className="h-4 w-4" />
              Tra cứu CCCD ngay
            </Link>
          </div>

          {loadingEvents ? (
            <Card className="p-8 text-center text-sm text-slate-500">
              Đang tải danh sách chiến dịch hiến máu...
            </Card>
          ) : events.length === 0 ? (
            <Card className="p-8 text-center text-sm text-slate-500">
              Hiện chưa có chiến dịch hiến máu nào đang mở hoặc sắp diễn ra. Nhân viên Hội Chữ Thập
              Đỏ có thể tạo chiến dịch mới trong cổng quản trị.
            </Card>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {[...events]
                .sort((a, b) => {
                  const order = { ACTIVE: 0, UPCOMING: 1, COMPLETED: 2, CANCELLED: 3 };
                  return (
                    order[computeEffectiveEventStatus(a, nowMs)] -
                    order[computeEffectiveEventStatus(b, nowMs)]
                  );
                })
                .map((ev) => {
                  const status = computeEffectiveEventStatus(ev, nowMs);
                  const expired = status === 'COMPLETED' || status === 'CANCELLED';
                  return (
                    <Card
                      key={ev.id}
                      className={`p-5 flex flex-col sm:flex-row items-center gap-5 transition ${
                        expired
                          ? 'opacity-55 grayscale-[45%] bg-slate-50/80 border-slate-200'
                          : 'hover:border-rose-300 hover:shadow-md bg-white'
                      }`}
                    >
                      <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-xs text-center">
                        <img
                          key={`${ev.id}-${activeBaseUrl}`}
                          src={`/api/v1/events/${ev.id}/qr-download?format=png&baseUrl=${encodeURIComponent(activeBaseUrl)}`}
                          alt={`QR Check-in ${ev.tenSuKien}`}
                          className={`h-36 w-36 object-contain ${expired ? 'opacity-40' : ''}`}
                          loading="lazy"
                        />
                        <div className="mt-1 text-[11px] font-medium text-slate-500">
                          {expired ? 'Đã quá thời gian' : 'Quét QR để đăng ký'}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 space-y-2.5 w-full">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            tone={
                              expired
                                ? 'slate'
                                : status === 'ACTIVE'
                                  ? 'emerald'
                                  : 'blue'
                            }
                          >
                            {expired
                              ? 'Đã quá hạn'
                              : status === 'ACTIVE'
                                ? 'Đang diễn ra'
                                : 'Sắp diễn ra'}
                          </Badge>
                          <span className="text-xs font-mono text-slate-500">{ev.maSuKien}</span>
                        </div>

                        <h3 className="font-bold text-base sm:text-lg text-slate-900 leading-snug">
                          {ev.tenSuKien}
                        </h3>

                        <div className="space-y-1 text-xs text-slate-600">
                          <div className="flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                            <span>
                              {ev.ngayToChuc?.slice(0, 10)} • {formatEventTimeShort(ev.gioBatDau)} –{' '}
                              {formatEventTimeShort(ev.gioKetThuc)}
                            </span>
                          </div>
                          <div className="flex items-start gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-2">
                              {ev.diaDiem}
                              {ev.diaChiChiTiet ? ` — ${ev.diaChiChiTiet}` : ''}
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 flex flex-wrap gap-2">
                          {expired ? (
                            <span
                              aria-disabled="true"
                              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-500 cursor-not-allowed select-none"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              Đã quá thời gian đăng ký
                            </span>
                          ) : (
                            <Link
                              to={`/checkin/${ev.id}`}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 shadow-xs"
                            >
                              <QrCode className="h-3.5 w-3.5" />
                              Check-in ngay
                            </Link>
                          )}
                          <Link
                            to={`/display/${ev.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <MonitorPlay className="h-3.5 w-3.5 text-sky-600" />
                            Bảng hàng đợi
                          </Link>
                        </div>
                      </div>
                    </Card>
                  );
                })}
            </div>
          )}
        </section>

        {/* SECTION 2: QUY TRÌNH 4 BƯỚC HIẾN MÁU AN TOÀN & HÌNH ẢNH HOẠT ĐỘNG */}
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D31820]">
                <ShieldCheck className="h-4 w-4" />
                Chuẩn hóa y tế
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#00558F] mt-1">
                Quy trình Hiến máu 4 Bước An Toàn
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Tuân thủ nghiêm ngặt Thông tư 26/2013/TT-BYT nhằm bảo vệ tối đa sức khỏe người hiến
              </p>
            </div>
            <Link
              to="/guidelines"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D31820] hover:underline"
            >
              Xem chi tiết quy chuẩn
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-sky-200 bg-white shadow-xs flex flex-col">
              <div className="relative h-56 sm:h-64 lg:flex-1 overflow-hidden">
                <img
                  src="/images/blood-drive-care.jpg"
                  alt="Không gian ngày hội hiến máu nhân đạo an toàn và thân thiện"
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover object-center"
                />
              </div>
              <div className="p-4 bg-[#F0F7FF] border-t border-sky-100">
                <div className="text-xs font-extrabold uppercase text-[#00558F]">
                  Môi trường tiếp nhận máu vô trùng — Chăm sóc tận tâm
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Đội ngũ y bác sĩ và điều dưỡng chuyên khoa trực tiếp sàng lọc, tư vấn sức khỏe và
                  chăm sóc chu đáo trước, trong và sau khi hiến máu.
                </p>
              </div>
            </div>

            <div className="lg:col-span-7 grid gap-4 sm:grid-cols-2">
            <Card className="p-5 border-slate-200 hover:border-rose-300 transition flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 font-extrabold text-sm border border-rose-100">
                    01
                  </span>
                  <QrCode className="h-5 w-5 text-slate-400" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm mb-1.5">Check-in CCCD</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Quét QR hoặc nhập CCCD 12 số. Hệ thống tự động kiểm tra khoảng cách đủ 84 ngày và
                  độ tuổi 18 - 60 để cấp STT khám.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-rose-600">
                Thời gian: ~1 - 2 phút
              </div>
            </Card>

            <Card className="p-5 border-slate-200 hover:border-amber-300 transition flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 font-extrabold text-sm border border-amber-100">
                    02
                  </span>
                  <Activity className="h-5 w-5 text-slate-400" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm mb-1.5">Khám &amp; Xét nghiệm</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Bác sĩ khám lâm sàng, đo huyết áp, cân nặng và chỉ định thể tích máu (250 / 350 /
                  450ml). Test nhanh nhóm máu &amp; virus.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-amber-600">
                Bác sĩ kết luận trực tiếp
              </div>
            </Card>

            <Card className="p-5 border-slate-200 hover:border-emerald-300 transition flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 font-extrabold text-sm border border-emerald-100">
                    03
                  </span>
                  <Droplets className="h-5 w-5 text-slate-400" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm mb-1.5">Tiếp nhận hiến máu</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Điều dưỡng lấy máu bằng túi vô trùng dùng 1 lần, bảo đảm an toàn sinh học tuyệt
                  đối trong thời gian từ 5 - 10 phút.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-emerald-600">
                Túi vô trùng 100%
              </div>
            </Card>

            <Card className="p-5 border-slate-200 hover:border-sky-300 transition flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 font-extrabold text-sm border border-sky-100">
                    04
                  </span>
                  <Sparkles className="h-5 w-5 text-slate-400" />
                </div>
                <h4 className="font-bold text-slate-900 text-sm mb-1.5">Nghỉ ngơi &amp; Chứng nhận</h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Nghỉ ngơi 15 phút, dùng bữa nhẹ, nhận bồi dưỡng và giấy chứng nhận hiến máu tình
                  nguyện có mã QR tra cứu trọn đời.
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] font-medium text-sky-600">
                Hoàn trả máu khi cần
              </div>
            </Card>
            </div>
          </div>
        </section>

        {/* SECTION 3: CẨM NANG 8 NHÓM MÁU & MA TRẬN TƯƠNG THÍCH */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D31820]">
                <Heart className="h-4 w-4" />
                Kiến thức y khoa
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#00558F] mt-1">
                Cẩm nang 8 Nhóm Máu &amp; Quy tắc Tương Thích
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Hiểu rõ nhóm máu giúp bạn chủ động đăng ký và hỗ trợ người bệnh trong tình huống cấp
                cứu khẩn cấp
              </p>
            </div>
            <Link
              to="/blood-matrix"
              className="inline-flex items-center gap-2 rounded-xl bg-[#00558F] text-white px-4 py-2 text-xs font-bold hover:bg-[#004473] transition"
            >
              Mở ma trận tương thích
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
            {[
              { type: 'O-', role: 'Chuyên cho Hồng cầu', badge: 'Hiếm (0.1%)', color: 'bg-rose-50 border-rose-200 text-rose-700' },
              { type: 'O+', role: 'Nhóm phổ biến nhất', badge: '45% dân số', color: 'bg-slate-50 border-slate-200 text-slate-700' },
              { type: 'A-', role: 'Chỉ nhận A-, O-', badge: 'Rất hiếm', color: 'bg-sky-50 border-sky-200 text-sky-700' },
              { type: 'A+', role: 'Cho A+, AB+', badge: '20% dân số', color: 'bg-slate-50 border-slate-200 text-slate-700' },
              { type: 'B-', role: 'Chỉ nhận B-, O-', badge: 'Rất hiếm', color: 'bg-teal-50 border-teal-200 text-teal-700' },
              { type: 'B+', role: 'Cho B+, AB+', badge: '30% dân số', color: 'bg-slate-50 border-slate-200 text-slate-700' },
              { type: 'AB-', role: 'Nhóm hiếm nhất', badge: '0.05% dân số', color: 'bg-violet-50 border-violet-200 text-violet-700' },
              { type: 'AB+', role: 'Chuyên nhận Hồng cầu', badge: '5% dân số', color: 'bg-emerald-50 border-emerald-200 text-emerald-700' },
            ].map((b) => (
              <div
                key={b.type}
                className={`rounded-2xl border p-3 text-center flex flex-col justify-between ${b.color}`}
              >
                <div>
                  <div className="text-xl font-black">{b.type}</div>
                  <div className="text-[10px] font-semibold mt-0.5 leading-tight">{b.role}</div>
                </div>
                <div className="text-[9px] font-medium opacity-80 mt-2">{b.badge}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
              <span>
                <strong>Lưu ý về Máu Hiếm Rh(-):</strong> Người có nhóm máu Rh(-) tại Việt Nam chỉ
                chiếm dưới 0,1%. Khi xảy ra tai nạn cấp cứu, két máu hiếm Zero-Trust sẽ kích hoạt quy
                trình gọi người hiến dự bị ngay lập tức.
              </span>
            </div>
            <Link
              to="/blood-matrix"
              className="shrink-0 font-bold underline hover:text-amber-950 text-xs"
            >
              Tra cứu người nhận &rarr;
            </Link>
          </div>
        </section>

        {/* SECTION 5: CÁC CỔNG HỆ THỐNG CHUYÊN BIỆT */}
        <section className="space-y-4">
          <div className="border-b border-slate-200/80 pb-3">
            <h2 className="text-xl font-bold text-slate-900">Cổng truy cập nghiệp vụ</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Dành cho Cán bộ điều phối, Bác sĩ khám lâm sàng, Kỹ thuật viên xét nghiệm và Người hiến máu
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Link
              to="/app"
              className="group rounded-2xl border-2 border-rose-200 bg-gradient-to-br from-white to-rose-50/50 p-4 shadow-xs hover:border-rose-400 hover:shadow-md transition"
            >
              <div className="h-9 w-9 rounded-xl bg-rose-600 text-white flex items-center justify-center mb-3 shadow-xs">
                <Activity className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-rose-600 flex items-center gap-1.5">
                Điều phối TT
                <span className="rounded-full bg-rose-100 px-1.5 py-0.2 text-[10px] font-semibold text-rose-700">Mới</span>
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Giám sát kho máu thời gian thực, ma trận Cung - Cầu và điều xe 115.
              </p>
            </Link>

            <Link
              to="/checkin"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-rose-300 hover:shadow-md transition"
            >
              <div className="h-9 w-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
                <QrCode className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-rose-600">
                Check-in Công Khai
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Tra cứu CCCD, chu kỳ 84 ngày và cấp STT tự động tại điểm hiến.
              </p>
            </Link>

            <Link
              to="/display"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-rose-300 hover:shadow-md transition"
            >
              <div className="h-9 w-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center mb-3">
                <MonitorPlay className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-sky-600">
                Màn Hình TV Hàng Đợi
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Hiển thị số thứ tự gọi khám, xét nghiệm và lấy máu real-time.
              </p>
            </Link>

            <Link
              to="/login"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-rose-300 hover:shadow-md transition"
            >
              <div className="h-9 w-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-3">
                <Hospital className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-amber-600">
                Bệnh Viện &amp; Cấp Cứu
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Yêu cầu máu khẩn cấp, xuất kho FEFO và xác nhận bàn giao túi máu.
              </p>
            </Link>

            <Link
              to="/login"
              className="group rounded-2xl border border-slate-200 bg-white p-4 shadow-xs hover:border-rose-300 hover:shadow-md transition sm:col-span-2 lg:col-span-1"
            >
              <div className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-3">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-emerald-600">
                Cổng Người Hiến
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Lịch sử hiến máu, đếm ngược 84 ngày và tải chứng nhận điện tử.
              </p>
            </Link>
          </div>
        </section>
      </main>

      {/* FOOTER ĐẦY ĐỦ THÔNG TIN BỘ Y TẾ & HỘI CHỮ THẬP ĐỎ */}
      <Footer />
    </div>
  );
}
