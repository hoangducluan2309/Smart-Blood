import {
  Activity,
  ArrowRight,
  Droplets,
  MapPin,
  Menu,
  Phone,
  QrCode,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import { useAuth } from '../contexts/AuthContext';

export function HeaderNav() {
  const { isAuthenticated, user } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const getDefaultPortal = () => {
    if (!user) return '/login';
    if (user.vaiTro === 'REGISTERED_DONOR') return '/app/donor';
    if (user.vaiTro === 'HOSPITAL_STAFF') return '/app/medical';
    return '/app/dashboard';
  };

  const navLinks = [
    { label: 'Trang chủ', to: '/' },
    { label: 'Quy trình & Tiêu chuẩn', to: '/guidelines' },
    { label: 'Cẩm nang nhóm máu', to: '/blood-matrix' },
    { label: 'Bảng hàng đợi TV', to: '/display' },
    { label: 'Check-in QR', to: '/checkin' },
    { label: 'Liên hệ', to: '/contact' },
  ];

  const isActive = (to: string) => {
    if (to === '/') return location.pathname === '/';
    return location.pathname === to;
  };

  return (
    <header className="bg-white sticky top-0 z-30 shadow-sm border-b border-slate-200">
      {/* DẢI THÔNG TIN HÀNH CHÍNH PHÍA TRÊN (SÁNG & CHUYÊN NGHIỆP) */}
      <div className="bg-[#EEF4FA] border-b border-slate-200/80 text-slate-700 py-1.5 px-4 text-[11px]">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#00558F]">
              <MapPin className="h-3.5 w-3.5 text-[#D31820] shrink-0" />
              <span className="hidden sm:inline">
                Địa chỉ: Số 01, đường Võ Thị Sáu, Phường Trấn Biên, TP. Đồng Nai
              </span>
              <span className="sm:hidden">Hội Chữ Thập Đỏ Thành phố Đồng Nai</span>
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <a
              href="tel:02513822584"
              className="hidden md:inline-flex items-center gap-1 text-slate-600 hover:text-[#00558F] transition font-medium"
            >
              <Phone className="h-3 w-3 text-[#00558F]" />
              <span>Hiến máu: (0251) 3822 584</span>
            </a>
            <span className="hidden md:inline text-slate-300">|</span>
            <a
              href="tel:19006868"
              className="inline-flex items-center gap-1 text-[#D31820] font-bold hover:underline"
            >
              <Phone className="h-3 w-3" />
              <span>Cấp cứu máu 24/7: 1900 6868</span>
            </a>
          </div>
        </div>
      </div>

      {/* DẢI NHẬN DIỆN THƯƠNG HIỆU Y TẾ CHÍNH (NỀN TRẮNG) */}
      <div className="bg-white">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 sm:h-12 sm:w-12 rounded-xl bg-gradient-to-br from-[#E11D2E] to-[#B9121B] flex items-center justify-center text-white shadow-sm shrink-0 border border-rose-200">
              <Droplets className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-sm sm:text-base md:text-lg text-[#D31820] tracking-tight uppercase leading-tight truncate">
                HỘI CHỮ THẬP ĐỎ THÀNH PHỐ ĐỒNG NAI — SMARTBLOOD
              </div>
              <div className="text-[10px] sm:text-xs font-bold text-[#00558F] uppercase tracking-wide truncate mt-0.5">
                CỔNG HIẾN MÁU NHÂN ĐẠO &amp; ĐIỀU PHỐI MÁU TRỰC TUYẾN
              </div>
            </div>
          </Link>

          {/* CỤM NÚT THAO TÁC PHẢI */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/checkin"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-[#D31820] bg-rose-50 hover:bg-rose-100 border border-rose-200 transition whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span>QR Check-in</span>
            </Link>

            {isAuthenticated ? (
              <Link
                to={getDefaultPortal()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#00558F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004473] shadow-xs transition whitespace-nowrap"
              >
                <span>Vào hệ thống</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/register"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#00558F] hover:bg-sky-50 hover:border-sky-200 transition whitespace-nowrap"
                >
                  Đăng ký
                </Link>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00558F] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004473] shadow-xs transition whitespace-nowrap"
                >
                  <span>Đăng nhập</span>
                </Link>
              </div>
            )}

            {/* HAMBURGER CHO MOBILE / TABLET */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              aria-label="Mở menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* THANH MENU ĐIỀU HƯỚNG ĐỎ Y TẾ ĐẶC TRƯNG (DESKTOP) */}
      <nav className="hidden lg:block bg-[#D31820] text-white">
        <div className="max-w-6xl mx-auto px-4 flex items-center justify-between">
          <div className="flex items-center overflow-x-auto">
            {navLinks.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                className={`px-3.5 py-2.5 text-[12px] font-bold uppercase tracking-wide transition whitespace-nowrap ${
                  isActive(item.to)
                    ? 'bg-[#A61017] text-white'
                    : 'text-white/95 hover:bg-[#B8141B] hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>

          <Link
            to="/guidelines"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rose-50 hover:text-white py-2 whitespace-nowrap"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-200" />
            <span>Chuẩn Bộ Y tế (TT 26/2013)</span>
          </Link>
        </div>
      </nav>

      {/* DRAWER MENU DI ĐỘNG */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3 shadow-lg text-xs">
          <nav className="flex flex-col space-y-1">
            {navLinks.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3 py-2.5 rounded-lg font-bold transition ${
                  isActive(item.to)
                    ? 'text-[#D31820] bg-rose-50'
                    : 'text-slate-700 hover:bg-sky-50 hover:text-[#00558F]'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="pt-3 border-t border-slate-100 flex flex-col gap-2">
            <Link
              to="/app/dashboard"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-sky-200 bg-sky-50 py-2.5 font-bold text-[#00558F] hover:bg-sky-100"
            >
              <Activity className="h-4 w-4 text-[#D31820]" />
              <span>Bảng điều phối thông minh</span>
            </Link>

            {!isAuthenticated && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full rounded-lg border border-rose-200 bg-rose-50 py-2.5 font-bold text-center text-[#D31820] hover:bg-rose-100"
                >
                  Đăng ký
                </Link>
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full rounded-lg bg-[#00558F] py-2.5 font-bold text-center text-white hover:bg-[#004473]"
                >
                  Đăng nhập
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
