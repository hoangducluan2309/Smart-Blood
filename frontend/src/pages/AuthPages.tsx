import { Droplets, Eye, EyeOff, Info } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, Card } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { getPostLoginPath } from '../lib/auth-routing';
import { formatAccountDisplay } from '../lib/formatters';
import type { UserRole } from '../types/api';

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-[#EFF6FF] via-[#F8FAFC] to-[#FFF5F6] flex flex-col justify-center py-12 px-4">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center mb-6">
        <Link to="/" className="inline-flex items-center gap-2.5">
          <div className="h-10 w-10 rounded-xl bg-[#D31820] flex items-center justify-center text-white shadow-sm">
            <Droplets className="h-5 w-5" />
          </div>
          <span className="text-xl font-extrabold text-[#00558F]">SmartBlood</span>
        </Link>
        <h1 className="mt-4 text-2xl font-extrabold text-[#00558F]">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{subtitle}</p>
      </div>
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <Card className="p-6 sm:p-8 border-t-4 border-t-[#D31820] shadow-sm">{children}</Card>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { user, login, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [identifier, setIdentifier] = useState('');
  const [matKhau, setMatKhau] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inputsUnlocked, setInputsUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const rawRedirect = searchParams.get('redirect') ?? '';
  const safeRedirect =
    rawRedirect.startsWith('/app/') && !rawRedirect.startsWith('//') ? rawRedirect : null;

  const handleNavigateByRole = (role: UserRole) => {
    navigate(getPostLoginPath(role, safeRedirect), { replace: true });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const u = await login(identifier.trim(), matKhau);
      handleNavigateByRole(u.vaiTro);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Đăng nhập thất bại. Vui lòng kiểm tra lại tài khoản hoặc mật khẩu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Đăng nhập hệ thống"
      subtitle="Dành cho Quản trị viên, Hội Chữ Thập Đỏ, Bệnh viện và Người hiến máu"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {isAuthenticated && user && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 flex items-center justify-between">
            <div>
              Đang đăng nhập: <strong>{formatAccountDisplay(user.email)}</strong> ({user.vaiTro})
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleNavigateByRole(user.vaiTro)}
                className="font-bold text-blue-700 hover:underline cursor-pointer"
              >
                Vào làm việc →
              </button>
              <button
                type="button"
                onClick={() => {
                  logout();
                  setError(null);
                }}
                className="font-bold text-rose-600 hover:underline cursor-pointer border-l border-blue-200 pl-2"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        )}

        {error && <Alert tone="error" message={error} />}
        {safeRedirect?.startsWith('/app/confirm-bag') && (
          <Alert
            tone="info"
            message="Bạn đang truy cập từ mã QR xác nhận túi máu. Vui lòng đăng nhập tài khoản Bệnh viện hoặc Điều phối để mở phiếu xác nhận."
          />
        )}
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Email hoặc số CCCD (12 số)
          </label>
          <input
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            readOnly={!inputsUnlocked}
            onFocus={() => setInputsUnlocked(true)}
            onPointerDown={() => setInputsUnlocked(true)}
            required
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Nhập Email hoặc số CCCD"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Mật khẩu</label>
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              readOnly={!inputsUnlocked}
              onFocus={() => setInputsUnlocked(true)}
              onPointerDown={() => setInputsUnlocked(true)}
              required
              value={matKhau}
              onChange={(e) => setMatKhau(e.target.value)}
              placeholder="Nhập mật khẩu"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer shadow-sm"
        >
          {loading ? 'Đang xác thực...' : 'Đăng nhập'}
        </button>

        <p className="text-[11px] text-slate-500 text-center">
          Mỗi tab trình duyệt là một phiên độc lập — bạn có thể mở nhiều tab để đăng nhập nhiều tài khoản cùng lúc.
        </p>

        <div className="flex items-center justify-between text-xs pt-2">
          <Link to="/forgot-password" className="text-rose-600 hover:underline font-medium">
            Quên mật khẩu?
          </Link>
          <Link to="/register" className="text-slate-600 hover:text-slate-900 font-medium">
            Đăng ký tài khoản người hiến →
          </Link>
        </div>

      </form>
    </AuthShell>
  );
}

export function RegisterDonorPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryCccd = searchParams.get('cccd')?.replace(/\D/g, '').slice(0, 12) ?? '';
  const fromCheckin = searchParams.get('from') === 'checkin';
  const { login } = useAuth();
  const [cccd, setCccd] = useState(queryCccd);
  const [ngaySinh, setNgaySinh] = useState('');
  const [hoTen, setHoTen] = useState('');
  const [gioiTinh, setGioiTinh] = useState<'NAM' | 'NU' | 'KHAC'>('NAM');
  const [soDienThoai, setSoDienThoai] = useState('');
  const [diaChi, setDiaChi] = useState('');
  const [email, setEmail] = useState('');
  const [matKhau, setMatKhau] = useState('');
  const [credInputsUnlocked, setCredInputsUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [cccdChecking, setCccdChecking] = useState(false);

  // Gioi han 18 - 60 tuoi theo Thong tu 26/2013/TT-BYT
  const today = new Date();
  const maxBirthDate = new Date(today.getFullYear() - 18, today.getMonth(), today.getDate())
    .toISOString()
    .slice(0, 10);
  const minBirthDate = new Date(today.getFullYear() - 60, today.getMonth(), today.getDate())
    .toISOString()
    .slice(0, 10);

  const checkExistingCccd = async (val: string) => {
    if (val.length !== 12) return;
    setCccdChecking(true);
    try {
      const res = await apiRequest<{ isNewDonor: boolean; message?: string }>(
        '/api/v1/public/checkin/lookup-cccd',
        {
          method: 'POST',
          body: { cccd: val },
          auth: false,
        },
      );
      if (res && res.data?.isNewDonor === false) {
        setError(
          'Số CCCD này đã có trong hệ thống hoặc đã từng hiến máu. Vui lòng đăng nhập hoặc sử dụng Quên mật khẩu.',
        );
      }
    } catch {
      // Neu lookup co loi thi bo qua de form submit xu ly
    } finally {
      setCccdChecking(false);
    }
  };

  const handleRegisterAndLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    // Kiem tra CCCD dung 12 chu so
    const cleanCccd = cccd.trim();
    if (!/^[0-9]{12}$/.test(cleanCccd)) {
      setError('Số thẻ CCCD phải gồm đúng 12 chữ số.');
      return;
    }

    // Kiem tra ngay sinh tu 18 den 60 tuoi
    if (!ngaySinh) {
      setError('Vui lòng chọn ngày sinh.');
      return;
    }
    const birth = new Date(ngaySinh);
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    if (age < 18 || age > 60) {
      setError(`Người hiến phải từ đủ 18 tuổi đến 60 tuổi (hiện tại ${age} tuổi) theo quy định y tế.`);
      return;
    }

    // Kiem tra so dien thoai dung 10 chu so (bat dau bang 0)
    const cleanPhone = soDienThoai.trim();
    if (!cleanPhone || !/^0[0-9]{9}$/.test(cleanPhone)) {
      setError('Số điện thoại phải gồm đúng 10 chữ số (bắt đầu bằng số 0).');
      return;
    }

    setLoading(true);
    try {
      const cleanEmail = email.trim();
      // Dang ky truc tiep khong can OTP -> Tai khoan duoc kich hoat ACTIVE ngay
      await apiRequest('/api/v1/auth/register-donor', {
        method: 'POST',
        body: {
          cccd: cleanCccd,
          ngaySinh,
          email: cleanEmail || undefined,
          matKhau,
          hoTen: hoTen.trim(),
          gioiTinh: gioiTinh || undefined,
          soDienThoai: cleanPhone,
          diaChi: diaChi.trim() || undefined,
        },
        auth: false,
      });

      // Tu dong dang nhap ngay sau khi dang ky thanh cong (uu tien email, neu de trong thi dung CCCD)
      try {
        const u = await login(cleanEmail || cleanCccd, matKhau);
        navigate(getPostLoginPath(u.vaiTro));
      } catch {
        navigate('/login');
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Đăng ký tài khoản thất bại. Vui lòng kiểm tra lại thông tin.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Đăng ký tài khoản Người hiến máu"
      subtitle="Đăng ký tài khoản trực tuyến (kích hoạt ngay, không cần mã OTP)"
    >
      <form onSubmit={handleRegisterAndLogin} autoComplete="off" className="space-y-4">
        {fromCheckin && (
          <div className="rounded-xl border border-sky-300 bg-sky-50 p-3.5 text-xs text-sky-900 flex items-start gap-2.5 shadow-xs">
            <Info className="h-4 w-4 text-sky-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-sky-950 text-xs">Chưa có thông tin số CCCD trong hệ thống</div>
              <div className="text-sky-800 mt-0.5 leading-relaxed">
                Hệ thống chưa tìm thấy hồ sơ của CCCD <strong>{cccd}</strong>. Vui lòng hoàn tất biểu mẫu đăng ký bên dưới. Tài khoản sẽ được kích hoạt ngay!
              </div>
            </div>
          </div>
        )}

        {error && <Alert tone="error" message={error} />}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              CCCD (12 số) * {cccdChecking && <span className="text-rose-500 font-normal text-[11px]">(Đang kiểm tra...)</span>}
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={12}
              value={cccd}
              onChange={(e) => {
                const val = e.target.value.replace(/\D/g, '').slice(0, 12);
                setCccd(val);
                if (error) setError(null);
                if (val.length === 12) checkExistingCccd(val);
              }}
              onBlur={() => {
                if (cccd.length === 12) checkExistingCccd(cccd);
              }}
              placeholder="07509100xxxx"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono tracking-wider"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Ngày sinh (18 - 60 tuổi) *</label>
            <input
              type="date"
              required
              min={minBirthDate}
              max={maxBirthDate}
              value={ngaySinh}
              onChange={(e) => {
                setNgaySinh(e.target.value);
                if (error) setError(null);
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên *</label>
            <input
              type="text"
              required
              value={hoTen}
              onChange={(e) => setHoTen(e.target.value)}
              placeholder="Nguyễn Văn A"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Giới tính</label>
            <select
              value={gioiTinh}
              onChange={(e) => setGioiTinh(e.target.value as 'NAM' | 'NU' | 'KHAC')}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            >
              <option value="NAM">Nam</option>
              <option value="NU">Nữ</option>
              <option value="KHAC">Khác</option>
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Số điện thoại (10 số) *</label>
            <input
              type="tel"
              inputMode="numeric"
              required
              maxLength={10}
              value={soDienThoai}
              onChange={(e) => {
                const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                setSoDienThoai(val);
                if (error) setError(null);
              }}
              placeholder="0912345678"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20 font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Địa chỉ</label>
            <input
              type="text"
              value={diaChi}
              onChange={(e) => setDiaChi(e.target.value)}
              placeholder="Biên Hòa, Đồng Nai"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Email đăng nhập (không bắt buộc)
          </label>
          <input
            type="email"
            name="donor_register_email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            readOnly={!credInputsUnlocked}
            onFocus={() => setCredInputsUnlocked(true)}
            onPointerDown={() => setCredInputsUnlocked(true)}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Để trống nếu không dùng email (đăng nhập bằng CCCD)"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Mật khẩu (tối thiểu 8 ký tự) *
          </label>
          <input
            type="password"
            name="donor_register_password"
            autoComplete="new-password"
            readOnly={!credInputsUnlocked}
            onFocus={() => setCredInputsUnlocked(true)}
            onPointerDown={() => setCredInputsUnlocked(true)}
            required
            minLength={8}
            value={matKhau}
            onChange={(e) => setMatKhau(e.target.value)}
            placeholder="••••••••"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer shadow-sm transition"
        >
          {loading ? 'Đang xử lý đăng nhập...' : 'Đăng Nhập'}
        </button>

        <div className="text-center text-xs pt-2">
          <Link to="/login" className="text-slate-600 hover:text-slate-900 font-medium">
            Đã có tài khoản? Đăng nhập
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [matKhauMoi, setMatKhauMoi] = useState('');
  const [inputsUnlocked, setInputsUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim() },
        auth: false,
      });
      setInfo(
        res.message ??
          'Mã OTP đặt lại mật khẩu đã được gửi đến Gmail của bạn (nếu tài khoản tồn tại).',
      );
      setStep('reset');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gửi yêu cầu thất bại');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiRequest('/api/v1/auth/reset-password', {
        method: 'POST',
        body: { email: email.trim(), otp: otp.trim(), matKhauMoi },
        auth: false,
      });
      navigate('/login');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Đặt lại mật khẩu thất bại');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Khôi phục mật khẩu"
      subtitle="Xác thực qua mã OTP gửi đến Gmail cá nhân của bạn"
    >
      {step === 'request' ? (
        <form onSubmit={handleRequest} autoComplete="off" className="space-y-4">
          {error && <Alert tone="error" message={error} />}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Gmail / Email cá nhân đã đăng ký *
            </label>
            <input
              type="email"
              name="forgot_email"
              autoComplete="off"
              readOnly={!inputsUnlocked}
              onFocus={() => setInputsUnlocked(true)}
              onPointerDown={() => setInputsUnlocked(true)}
              required
              placeholder="example@gmail.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer shadow-sm"
          >
            {loading ? 'Đang gửi mã...' : 'Gửi mã OTP về Gmail'}
          </button>
          <div className="text-center text-xs pt-2">
            <Link to="/login" className="text-slate-600 hover:text-slate-900 font-medium">
              ← Quay lại đăng nhập
            </Link>
          </div>
        </form>
      ) : (
        <form onSubmit={handleReset} autoComplete="off" className="space-y-4">
          {info && <Alert tone="info" message={info} />}
          {error && <Alert tone="error" message={error} />}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Mã OTP (6 chữ số gửi đến Gmail {email}) *
            </label>
            <input
              type="text"
              name="forgot_otp"
              autoComplete="one-time-code"
              required
              pattern="\d{6}"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="123456"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-lg font-bold tracking-widest focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Mật khẩu mới (tối thiểu 8 ký tự) *
            </label>
            <input
              type="password"
              name="forgot_new_password"
              autoComplete="new-password"
              readOnly={!inputsUnlocked}
              onFocus={() => setInputsUnlocked(true)}
              onPointerDown={() => setInputsUnlocked(true)}
              required
              minLength={8}
              value={matKhauMoi}
              onChange={(e) => setMatKhauMoi(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-500/20"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer shadow-sm"
          >
            {loading ? 'Đang cập nhật...' : 'Đặt lại mật khẩu'}
          </button>
          <div className="text-center text-xs pt-2">
            <button
              type="button"
              onClick={() => setStep('request')}
              className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
            >
              ← Gửi lại mã OTP khác
            </button>
          </div>
        </form>
      )}
    </AuthShell>
  );
}
