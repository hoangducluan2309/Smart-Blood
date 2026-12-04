import { ArrowUp, Droplets, Mail, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Footer() {
  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="bg-gradient-to-b from-[#F0F6FC] to-white text-slate-700 border-t-4 border-[#D31820] text-xs">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="grid gap-6 md:grid-cols-12 items-start">
          {/* THÔNG TIN CHÍNH */}
          <div className="md:col-span-7 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-[#D31820] flex items-center justify-center text-white shadow-xs">
                <Droplets className="h-5 w-5" />
              </div>
              <div>
                <div className="font-extrabold text-sm sm:text-base text-[#00558F] tracking-tight uppercase">
                  SmartBlood — Hội Chữ Thập Đỏ Thành phố Đồng Nai
                </div>
                <div className="text-[11px] text-[#D31820] font-semibold">
                  Hệ thống Vận động Hiến máu Tình nguyện &amp; Điều phối Máu An toàn
                </div>
              </div>
            </Link>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-slate-600 pt-1">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#D31820] shrink-0" />
                Số 01, đường Võ Thị Sáu, Phường Trấn Biên, TP. Đồng Nai
              </span>
              <a
                href="tel:19006868"
                className="inline-flex items-center gap-1.5 font-semibold text-[#00558F] hover:text-[#D31820] transition"
              >
                <Phone className="h-3.5 w-3.5 text-[#D31820] shrink-0" />
                Hotline: 1900 6868
              </a>
              <span className="inline-flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-[#00558F] shrink-0" />
                hienmau@redcross-dongnai.vn
              </span>
            </div>
          </div>

          {/* LIÊN KẾT NHANH */}
          <div className="md:col-span-5 flex flex-col md:items-end justify-between gap-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#00558F]">
              Thông tin &amp; Dịch vụ hiến máu
            </div>
            <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-slate-700 font-semibold">
              <Link to="/guidelines" className="hover:text-[#D31820] transition">
                Tiêu chuẩn y tế
              </Link>
              <Link to="/blood-matrix" className="hover:text-[#D31820] transition">
                Cẩm nang nhóm máu
              </Link>
              <Link to="/checkin" className="hover:text-[#D31820] transition">
                QR Check-in
              </Link>
              <Link to="/display" className="hover:text-[#D31820] transition">
                Bảng hàng đợi
              </Link>
              <Link to="/contact" className="hover:text-[#D31820] transition">
                Liên hệ
              </Link>
            </nav>
          </div>
        </div>

        {/* CHÂN TRANG */}
        <div className="mt-6 pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-slate-500 text-[11px]">
          <div>
            © 2026 SmartBlood — Hội Chữ Thập Đỏ Thành phố Đồng Nai. Chuẩn hóa theo Thông tư 26/2013/TT-BYT.
          </div>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-[#00558F] hover:border-[#00558F] transition cursor-pointer"
          >
            <span>Lên đầu trang</span>
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </footer>
  );
}
