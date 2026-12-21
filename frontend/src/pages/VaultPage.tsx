import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  KeyRound,
  Lock,
  PhoneCall,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { Alert, Badge, BloodGroupPill, Card } from '../components/ui';
import { useAppLayoutRefreshAction } from '../contexts/AppLayoutOutletContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { normalizeTv2RareDonors } from '../lib/tv2DataScope';
import type { RareBloodVaultDonorRecord, RareDonorMasked } from '../types/api';

interface RevealedContact {
  donorId: string;
  hoTen: string;
  nhomMauHiem: string;
  soDienThoai: string;
  diaChi: string;
  expiresAt: string;
}

export function VaultPage() {
  const { user } = useAuth();
  const [donors, setDonors] = useState<RareDonorMasked[]>([]);
  const [loadingDonors, setLoadingDonors] = useState(false);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');

  // Selected donor for unlocking
  const [selectedDonor, setSelectedDonor] = useState<RareDonorMasked | null>(null);

  // Stepper state: 1 = Request, 2 = OTP delivery, 3 = Verify & Reveal
  const [activeStep, setActiveStep] = useState<1 | 2 | 3>(1);

  // Form inputs
  const [donorId, setDonorId] = useState('');
  const [maBenhAn, setMaBenhAn] = useState('BA-CAPCUU-2026-01');
  const [requestId, setRequestId] = useState('');
  const [requesterUserId, setRequesterUserId] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpUnlockComplete, setOtpUnlockComplete] = useState(false);
  const [responsibilityConfirmed, setResponsibilityConfirmed] = useState(false);
  const [openerName, setOpenerName] = useState('');
  const [openerIdNumber, setOpenerIdNumber] = useState('');
  const [reason, setReason] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [unlockHistory, setUnlockHistory] = useState<
    Array<{
      requestId: string;
      donorId: string;
      donorName: string;
      nhomMauHiem: string | null;
      maBenhAn: string;
      trangThai: string;
      requesterEmail: string | null;
      hospitalName: string | null;
      approverEmail: string | null;
      nguoiMoHoTen: string | null;
      nguoiMoId: string | null;
      lyDoMo: string | null;
      createdAt: string;
      approvedAt: string | null;
      expiresAt: string | null;
    }>
  >([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [unlockMode, setUnlockMode] = useState<'EMAIL_OTP' | 'EMERGENCY'>('EMAIL_OTP');
  const isAdmin = user?.vaiTro === 'ADMIN';
  const isEmergencyDoctor = user?.vaiTro === 'HOSPITAL_STAFF';
  const isEmergencyOverride = isEmergencyDoctor && unlockMode === 'EMERGENCY';
  const isOriginalRequester = !requesterUserId || user?.userId === requesterUserId;

  // Result & timer
  const [revealed, setRevealed] = useState<RevealedContact | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Status banners & loading
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Fetch rare donors list & unlock history (history is ADMIN-only)
  const fetchUnlockHistory = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingHistory(true);
    try {
      const res = await apiRequest<
        Array<{
          requestId: string;
          donorId: string;
          donorName: string;
          nhomMauHiem: string | null;
          maBenhAn: string;
          trangThai: string;
          requesterEmail: string | null;
          hospitalName: string | null;
          approverEmail: string | null;
          nguoiMoHoTen: string | null;
          nguoiMoId: string | null;
          lyDoMo: string | null;
          createdAt: string;
          approvedAt: string | null;
          expiresAt: string | null;
        }>
      >('/api/v1/vault/unlock-history');
      setUnlockHistory(res.data ?? []);
    } catch {
      // ignore history refresh failure
    } finally {
      setLoadingHistory(false);
    }
  }, [isAdmin]);

  const fetchDonors = useCallback(async () => {
    setLoadingDonors(true);
    try {
      const res = await apiRequest<RareBloodVaultDonorRecord[]>('/api/v1/vault/donors');
      setDonors(normalizeTv2RareDonors(res.data));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách két máu hiếm');
    } finally {
      setLoadingDonors(false);
    }
  }, []);

  useEffect(() => {
    void fetchDonors();
    if (isAdmin) {
      void fetchUnlockHistory();
    }
  }, [fetchDonors, fetchUnlockHistory, isAdmin]);

  const refreshToolbar = useCallback(() => {
    void fetchDonors();
    if (isAdmin) {
      void fetchUnlockHistory();
    }
  }, [fetchDonors, fetchUnlockHistory, isAdmin]);
  useAppLayoutRefreshAction(isEmergencyDoctor ? refreshToolbar : null);

  // Filtered rare donors
  const filteredDonors = useMemo(() => {
    return donors.filter((d) => {
      const matchSearch =
        d.hoTen.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.donorId.toLowerCase().includes(searchQuery.toLowerCase()) ||
        d.soDienThoaiMasked.includes(searchQuery);

      if (!matchSearch) return false;

      if (selectedGroupFilter !== 'ALL') {
        const fullGroup = `${d.nhomMau}${d.rhFactor}`;
        return fullGroup === selectedGroupFilter || d.nhomMau === selectedGroupFilter;
      }
      return true;
    });
  }, [donors, searchQuery, selectedGroupFilter]);

  // Handle selecting a donor from the table
  const handleSelectDonor = (donor: RareDonorMasked) => {
    setSelectedDonor(donor);
    setDonorId(donor.donorId);
    setResponsibilityConfirmed(false);
    setUnlockMode('EMAIL_OTP');
    setActiveStep(1);
    setError(null);
    setNotice(`Đã chọn người hiến máu hiếm: ${donor.hoTen} (${donor.nhomMau}${donor.rhFactor}). Vui lòng điền mã bệnh án để yêu cầu mở két.`);
    const el = document.getElementById('vault-stepper-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Step 1: Submit unlock request
  const handleRequestUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!donorId.trim()) {
      setError('Vui lòng chọn hoặc nhập mã người hiến máu hiếm (Donor UUID)');
      return;
    }
    if (!maBenhAn.trim()) {
      setError('Vui lòng nhập mã bệnh án hoặc mã ca cấp cứu');
      return;
    }
    if (isEmergencyOverride) {
      if (openerName.trim().length < 2) {
        setError('Vui lòng điền họ tên người mở két trực tiếp');
        return;
      }
      if (openerIdNumber.trim().length < 2) {
        setError('Vui lòng điền số ID / mã nhân viên / CCCD người mở két');
        return;
      }
      if (reason.trim().length < 5) {
        setError('Vui lòng ghi rõ lý do mở trực tiếp (tối thiểu 5 ký tự)');
        return;
      }
    }

    setError(null);
    setNotice(null);
    setIsSubmitting(true);

    try {
      const request = isEmergencyOverride
        ? await apiRequest<{
            requestId: string;
            otpSentTo?: string;
          }>('/api/v1/vault/emergency-unlock', {
            method: 'POST',
            body: {
              donorId: donorId.trim(),
              maBenhAn: maBenhAn.trim(),
              openerName: openerName.trim(),
              openerIdNumber: openerIdNumber.trim(),
              reason: reason.trim(),
              responsibilityConfirmed,
            },
          })
        : await apiRequest<{ requestId: string; otpSentTo?: string }>(
            '/api/v1/vault/request-unlock',
            {
              method: 'POST',
              body: { donorId: donorId.trim(), maBenhAn: maBenhAn.trim() },
            },
          );

      setRequestId(request.data.requestId);
      setRequesterUserId(user?.userId ?? null);
      if (isAdmin) {
        void fetchUnlockHistory();
      }
      if (isEmergencyOverride) {
        setOtpUnlockComplete(false);
        setNotice('Đã mở két khẩn cấp theo xác nhận chịu trách nhiệm và ghi nhận đầy đủ vào lịch sử CSDL.');
        setActiveStep(3);
        await executeReveal(request.data.requestId);
      } else {
        setOtp('');
        setOtpSentTo(request.data.otpSentTo ?? null);
        setOtpUnlockComplete(false);
        setNotice(
          `Đã gửi yêu cầu #${request.data.requestId}. Mã OTP đã gửi tới ${request.data.otpSentTo ?? 'email đã cấu hình'}; nhập mã ở Bước 3 để mở.`,
        );
        setActiveStep(3);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Gửi yêu cầu mở két thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 3: Verify the emailed OTP and reveal the contact
  const handleUnlockWithOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!requestId.trim()) {
      setError('Vui lòng gửi yêu cầu mở két ở Bước 1 trước.');
      return;
    }
    if (!otp.trim() || otp.trim().length !== 6) {
      setError('Vui lòng nhập đúng mã OTP gồm 6 chữ số');
      return;
    }

    setError(null);
    setNotice(null);
    setIsSubmitting(true);

    try {
      await apiRequest('/api/v1/vault/unlock-with-otp', {
        method: 'POST',
        body: { requestId: requestId.trim(), otp: otp.trim() },
      });
      setOtpUnlockComplete(true);
      setNotice('OTP chính xác. Đang mở thông tin người hiến...');
      await executeReveal(requestId.trim());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Mở két thất bại hoặc OTP không hợp lệ');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Step 3: Reveal decrypted contact
  const executeReveal = async (reqId: string) => {
    if (!reqId.trim()) return;
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await apiRequest<RevealedContact>(`/api/v1/vault/${reqId.trim()}/reveal`);
      setRevealed(res.data);
      setActiveStep(3);

      // Initialize countdown timer
      if (res.data.expiresAt) {
        const diff = Math.max(0, Math.floor((new Date(res.data.expiresAt).getTime() - Date.now()) / 1000));
        setRemainingSeconds(diff);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể giải mã thông tin liên hệ');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Countdown timer effect for 15-minute window
  useEffect(() => {
    if (!revealed || remainingSeconds <= 0) return;

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          setRevealed(null);
          setNotice('Cửa sổ 15 phút đã kết thúc. Két máu hiếm đã tự động niêm phong lại để bảo mật thông tin.');
          setActiveStep(1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [revealed, remainingSeconds]);

  // Format seconds to mm:ss
  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  // Copy helper
  const handleCopy = (text: string, fieldName: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // Reset or lock vault again
  const handleLockVault = () => {
    setRevealed(null);
    setRequestId('');
    setRequesterUserId(null);
    setOtp('');
    setOtpSentTo(null);
    setOtpUnlockComplete(false);
    setResponsibilityConfirmed(false);
    setUnlockMode('EMAIL_OTP');
    setSelectedDonor(null);
    setDonorId('');
    setActiveStep(1);
    setNotice('Két máu hiếm đã được niêm phong an toàn.');
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Title & Zero-Trust Intro */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md shadow-violet-200">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
                Két Máu Hiếm Zero-Trust (Rh-)
              </h1>
              <p className="text-xs md:text-sm text-slate-500">
                Mã hóa AES-256-GCM; mở bằng OTP gửi qua Gmail hoặc mở khẩn cấp có xác nhận trách nhiệm của bác sĩ
              </p>
            </div>
          </div>
        </div>

        {user?.vaiTro !== 'HOSPITAL_STAFF' && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs">
            <div>
              <div className="text-slate-500">Tài khoản đang đăng nhập:</div>
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <span>{user?.email}</span>
                {user?.vaiTro === 'ADMIN' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-800">
                    QUẢN TRỊ VIÊN
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                    ĐIỀU PHỐI VIÊN
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Global Alerts */}
      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* Security Principles Educational Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 border-violet-100 bg-gradient-to-br from-violet-50/50 to-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-violet-800 uppercase tracking-wider">Bảo Mật Cấp 1</div>
              <div className="text-sm font-bold text-slate-900">Mã hóa AES-256-GCM</div>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            Số điện thoại &amp; địa chỉ của người hiến Rh- luôn được mã hóa trong cơ sở dữ liệu. Bác sĩ điều phối chỉ thấy SĐT dạng che `090****345`.
          </p>
        </Card>

        <Card className="p-4 border-amber-100 bg-gradient-to-br from-amber-50/50 to-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-amber-800 uppercase tracking-wider">XÁC THỰC CẤP 2</div>
              <div className="text-sm font-bold text-slate-900">OTP gửi qua Gmail</div>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            Mở thường cần OTP 6 số gửi đến Gmail đã cấu hình. Trong cấp cứu, bác sĩ bệnh viện có thể mở sau khi xác nhận trách nhiệm; cả hai cách đều được ghi nhật ký.
          </p>
        </Card>

        <Card className="p-4 border-emerald-100 bg-gradient-to-br from-emerald-50/50 to-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Bảo Mật Cấp 3</div>
              <div className="text-sm font-bold text-slate-900">Cửa Sổ Mở 15 Phút</div>
            </div>
          </div>
          <p className="mt-2 text-xs text-slate-600 leading-relaxed">
            Thông tin liên hệ chỉ giải mã trong 15 phút để gọi khẩn cấp. Hết thời gian, két tự động đóng lại và toàn bộ lịch sử được lưu vào Audit Log.
          </p>
        </Card>
      </div>

      {/* Rare Donors Directory Card */}
      <Card className="p-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-violet-600" />
              Danh Sách Người Hiến Máu Hiếm (Đã che PII)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chọn một người hiến để kích hoạt quy trình mở két khẩn cấp theo mã bệnh án
            </p>
          </div>

          <div className="flex items-center gap-2">
            {user?.vaiTro !== 'HOSPITAL_STAFF' && (
              <button
                type="button"
                onClick={() => void fetchDonors()}
                disabled={loadingDonors}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingDonors ? 'animate-spin' : ''}`} />
                Làm mới
              </button>
            )}
            <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-800">
              {filteredDonors.length} / {donors.length} hồ sơ Rh-
            </span>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm theo họ tên, số điện thoại che hoặc mã hồ sơ..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 pl-9 pr-4 py-2 text-xs md:text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Blood group filters */}
          <div className="flex flex-wrap items-center gap-1.5">
            {['ALL', 'O-', 'A-', 'B-', 'AB-'].map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setSelectedGroupFilter(group)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  selectedGroupFilter === group
                    ? 'bg-violet-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {group === 'ALL' ? 'Tất cả Rh-' : group}
              </button>
            ))}
          </div>
        </div>

        {/* Donors Table */}
        <div className="overflow-x-auto border border-slate-100 rounded-xl">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-200 bg-slate-50/75 text-xs uppercase text-slate-500 font-semibold">
              <tr>
                <th className="py-3 px-4">Họ và tên</th>
                <th className="py-3 px-4">Nhóm máu hiếm</th>
                <th className="py-3 px-4">SĐT Bảo Mật (Che PII)</th>
                <th className="py-3 px-4">Trạng thái két</th>
                <th className="py-3 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDonors.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400 text-sm">
                    {loadingDonors ? 'Đang tải dữ liệu két máu hiếm...' : 'Không tìm thấy hồ sơ người hiến máu hiếm phù hợp'}
                  </td>
                </tr>
              ) : (
                filteredDonors.map((d) => {
                  const isSelected = selectedDonor?.donorId === d.donorId;
                  return (
                    <tr
                      key={d.donorId}
                      className={`transition-colors ${
                        isSelected ? 'bg-violet-50/70 border-l-4 border-violet-600' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{d.hoTen}</div>
                        <div className="text-[11px] font-mono text-slate-400">{d.donorId.slice(0, 13)}...</div>
                      </td>
                      <td className="py-3 px-4">
                        <BloodGroupPill group={d.nhomMau} rh={d.rhFactor} />
                      </td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                          <Lock className="h-3 w-3 text-slate-500" />
                          <span>{d.soDienThoaiMasked || '090****...'}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <Badge tone="purple">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-1.5 w-1.5 rounded-full bg-violet-600 animate-pulse" />
                            Đang niêm phong AES
                          </span>
                        </Badge>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleSelectDonor(d)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-violet-600 text-white shadow-sm'
                              : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
                          }`}
                        >
                          {isSelected ? '✓ Đang chọn mở' : 'Mở két cấp cứu'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Visual Stepper Workflow Section */}
      <div id="vault-stepper-section" className="space-y-4">
        {/* Stepper Navigation Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700 font-bold text-sm">
              {isEmergencyOverride ? '2' : '3'}
            </span>
            <div className="font-bold text-slate-900 text-base">
              {isEmergencyOverride ? 'Quy Trình Cấp Cứu 2 Bước' : 'Quy Trình Mở Két 3 Bước'}
            </div>
          </div>

          {/* Steps Indicator */}
          <div className="flex items-center gap-2 text-xs font-semibold">
            {/* Step 1 badge */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
                activeStep === 1
                  ? 'border-violet-600 bg-violet-50 text-violet-700'
                  : activeStep > 1
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              {activeStep > 1 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span>1.</span>}
              <span>Yêu cầu mở két</span>
            </div>

            {!isEmergencyOverride && <ArrowRight className="h-3.5 w-3.5 text-slate-300" />}

            {/* Step 2 badge */}
            {!isEmergencyOverride && <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
                activeStep === 2
                  ? 'border-amber-600 bg-amber-50 text-amber-700'
                  : activeStep > 2
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              {activeStep > 2 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <span>2.</span>}
              <span>Xác nhận qua email lãnh đạo</span>
            </div>}

            <ArrowRight className="h-3.5 w-3.5 text-slate-300" />

            {/* Step 3 badge */}
            <div
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border ${
                activeStep === 3
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              <span>{isEmergencyOverride ? '2.' : '3.'}</span>
              <span>Giải mã &amp; Liên hệ</span>
            </div>
          </div>
        </div>

        {/* Step 1, 2, 3 Interactive Cards */}
        <div className={`grid gap-5 ${isEmergencyOverride ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
          {/* STEP 1: Yêu cầu mở két */}
          <Card
            className={`p-5 flex flex-col justify-between transition-all ${
              activeStep === 1 ? 'ring-2 ring-violet-500 shadow-md' : 'opacity-90'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-700 font-bold text-xs">
                    1
                  </div>
                  Yêu Cầu Mở Két
                </h3>
                <span className="text-[11px] font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md">
                  {isEmergencyDoctor ? 'Bác sĩ bệnh viện' : 'Điều phối viên'}
                </span>
              </div>

              {/* Selected Donor Preview Card */}
              {selectedDonor ? (
                <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50/60 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-violet-950 text-sm">{selectedDonor.hoTen}</span>
                    <BloodGroupPill group={selectedDonor.nhomMau} rh={selectedDonor.rhFactor} />
                  </div>
                  <div className="text-slate-600 font-mono text-[11px]">
                    SĐT: {selectedDonor.soDienThoaiMasked}
                  </div>
                  <div className="text-slate-400 font-mono text-[10px] truncate">
                    UUID: {selectedDonor.donorId}
                  </div>
                </div>
              ) : (
                <div className="mb-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500 text-center">
                  Chưa chọn người hiến. Hãy bấm nút <span className="font-semibold text-violet-700">"Mở két cấp cứu"</span> ở danh sách bên trên.
                </div>
              )}

              <form onSubmit={handleRequestUnlock} className="space-y-3">
                {isEmergencyDoctor && (
                  <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <legend className="px-1 text-xs font-semibold text-slate-700">Cách mở két</legend>
                    <label className="flex items-start gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="vault-unlock-mode"
                        checked={unlockMode === 'EMAIL_OTP'}
                        onChange={() => {
                          setUnlockMode('EMAIL_OTP');
                          setResponsibilityConfirmed(false);
                        }}
                        className="mt-0.5 accent-violet-700"
                      />
                      <span>Gửi yêu cầu xác nhận mở két qua email lãnh đạo</span>
                    </label>
                    <label className="flex items-start gap-2 text-xs text-slate-700">
                      <input
                        type="radio"
                        name="vault-unlock-mode"
                        checked={unlockMode === 'EMERGENCY'}
                        onChange={() => setUnlockMode('EMERGENCY')}
                        className="mt-0.5 accent-red-700"
                      />
                      <span>Mở trực tiếp trong cấp cứu và xác nhận chịu trách nhiệm</span>
                    </label>
                  </fieldset>
                )}

                <div>
                  <label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                    <span>Mã người hiến (Donor UUID)</span>
                    <span className="text-[10px] text-slate-400 font-normal">Tự điền khi chọn</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={donorId}
                    onChange={(e) => setDonorId(e.target.value)}
                    placeholder="Chọn từ danh sách trên..."
                    className="w-full mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono bg-slate-50 focus:bg-white focus:border-violet-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700">Mã bệnh án / Ca cấp cứu (*)</label>
                  <input
                    type="text"
                    required
                    value={maBenhAn}
                    onChange={(e) => setMaBenhAn(e.target.value)}
                    placeholder="VD: BA-CAPCUU-2026-01"
                    className="w-full mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold focus:border-violet-500 focus:outline-none"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Ghi rõ mã bệnh án để đối chiếu kiểm toán y tế.
                  </p>
                </div>

                {isEmergencyOverride && (
                  <div className="space-y-2.5 rounded-xl border border-red-200 bg-red-50/70 p-3">
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-xs font-semibold text-slate-800 block">
                          Họ tên người mở trực tiếp (*)
                        </label>
                        <input
                          type="text"
                          required
                          value={openerName}
                          onChange={(e) => setOpenerName(e.target.value)}
                          placeholder="VD: BS. Nguyễn Văn An"
                          className="w-full mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 focus:border-red-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-800 block">
                          Số ID / Mã NV / CCCD (*)
                        </label>
                        <input
                          type="text"
                          required
                          value={openerIdNumber}
                          onChange={(e) => setOpenerIdNumber(e.target.value)}
                          placeholder="VD: BS-BVTN-012 / 07509..."
                          className="w-full mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono font-semibold text-slate-900 focus:border-red-500 focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-800 block">
                        Lý do mở két trực tiếp (*)
                      </label>
                      <textarea
                        required
                        rows={2}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        placeholder="Ghi rõ lý do cấp cứu cần giải mã liên hệ người hiến máu hiếm..."
                        className="w-full mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none"
                      />
                    </div>
                    <label className="flex items-start gap-2 pt-1 text-xs leading-relaxed text-red-900">
                      <input
                        type="checkbox"
                        checked={responsibilityConfirmed}
                        onChange={(event) => setResponsibilityConfirmed(event.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-red-700"
                      />
                      <span>
                        Tôi xác nhận đây là trường hợp cấp cứu, chịu trách nhiệm về việc truy cập thông tin người hiến
                        và chỉ sử dụng thông tin cho ca bệnh án đã khai báo. Thao tác sẽ được ghi nhật ký kiểm toán.
                      </span>
                    </label>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    !donorId.trim() ||
                    (isEmergencyOverride &&
                      (!responsibilityConfirmed ||
                        openerName.trim().length < 2 ||
                        openerIdNumber.trim().length < 2 ||
                        reason.trim().length < 5))
                  }
                  className="w-full mt-2 rounded-xl bg-violet-600 py-2.5 text-sm font-bold text-white shadow hover:bg-violet-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  <KeyRound className="h-4 w-4" />
                  {isSubmitting
                    ? 'Đang gửi...'
                    : isEmergencyOverride
                    ? 'Xác nhận trách nhiệm & Mở két'
                    : 'Gửi yêu cầu xác nhận qua Gmail lãnh đạo'}
                </button>
              </form>
            </div>

            {requestId && !isEmergencyOverride && (
              <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                Mã yêu cầu hiện tại: <span className="font-mono font-bold text-slate-700">{requestId.slice(0, 13)}...</span>
              </div>
            )}
          </Card>

          {/* STEP 2: Email confirmation status */}
          {isEmergencyOverride ? null : (
            <Card
              className={`p-5 ${activeStep === 2 ? 'ring-2 ring-amber-500 shadow-md' : 'opacity-90'}`}
            >
              <h3 className="mb-3 font-bold text-slate-900">2. Xác nhận qua email lãnh đạo</h3>
              <p className="text-xs leading-relaxed text-slate-600">
                Mã xác nhận 6 số đã được gửi đến Gmail lãnh đạo ({otpSentTo ?? 'email đã cấu hình'}). Nhập mã tại
                Bước 3 để xác thực yêu cầu và xem thông tin. Mã có hiệu lực 5 phút; tối đa 3 lần nhập sai.
              </p>
            </Card>
          )}

          {/* STEP 3: Giải mã thông tin liên hệ (15 phút) */}
          <Card
            className={`p-5 flex flex-col justify-between transition-all ${
              activeStep === 3 ? 'ring-2 ring-emerald-500 shadow-md' : 'opacity-90'
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 font-bold text-xs">
                    {isEmergencyOverride ? '2' : '3'}
                  </div>
                  Giải Mã &amp; Liên Hệ Khẩn Cấp
                </h3>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                  15 Phút
                </span>
              </div>

              {/* Decrypted Contact Card with Countdown */}
              {revealed ? (
                <div className="space-y-3">
                  {/* Countdown Badge */}
                  <div className="flex items-center justify-between rounded-xl bg-emerald-600 px-3.5 py-2 text-white shadow-sm">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 animate-spin" />
                      <span className="text-xs font-semibold">Cửa sổ xem thông tin còn:</span>
                    </div>
                    <span className="font-mono text-base font-bold tracking-wider">
                      {formatTimer(remainingSeconds)}
                    </span>
                  </div>

                  {/* Decrypted Details Box */}
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-2.5">
                    <div>
                      <div className="text-[10px] uppercase font-bold text-emerald-800">Họ và tên người hiến</div>
                      <div className="text-base font-bold text-slate-900">{revealed.hoTen}</div>
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Nhóm máu hiếm: {revealed.nhomMauHiem}
                      </div>
                    </div>

                    {/* Decrypted Phone with Call & Copy button */}
                    <div className="pt-2 border-t border-emerald-200/60">
                      <div className="text-[10px] uppercase font-bold text-emerald-800">Số điện thoại liên hệ</div>
                      <div className="flex items-center justify-between mt-1">
                        <span className="font-mono text-base font-bold text-slate-900">
                          {revealed.soDienThoai}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy(revealed.soDienThoai, 'phone')}
                            className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-300 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer shadow-xs"
                          >
                            {copiedField === 'phone' ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                            {copiedField === 'phone' ? 'Đã chép' : 'Sao chép'}
                          </button>
                          <a
                            href={`tel:${revealed.soDienThoai}`}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 shadow-xs"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Gọi ngay
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Decrypted Address */}
                    <div className="pt-2 border-t border-emerald-200/60">
                      <div className="text-[10px] uppercase font-bold text-emerald-800">Địa chỉ cư trú</div>
                      <div className="flex items-start justify-between gap-2 mt-1">
                        <span className="text-slate-700 text-xs leading-relaxed">{revealed.diaChi}</span>
                        <button
                          type="button"
                          onClick={() => handleCopy(revealed.diaChi, 'address')}
                          className="shrink-0 p-1 rounded hover:bg-emerald-200/50 text-emerald-700 cursor-pointer"
                          title="Sao chép địa chỉ"
                        >
                          {copiedField === 'address' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Medical case tag */}
                    <div className="pt-2 border-t border-emerald-200/60 text-[10px] text-emerald-800 flex items-center justify-between">
                      <span>Ca cấp cứu: <strong>{maBenhAn}</strong></span>
                      <span>Hết hạn: {new Date(revealed.expiresAt).toLocaleTimeString('vi-VN')}</span>
                    </div>
                  </div>

                  {/* Lock button */}
                  <button
                    type="button"
                    onClick={handleLockVault}
                    className="w-full rounded-xl bg-slate-800 py-2.5 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Lock className="h-3.5 w-3.5" />
                    Khóa Két Lại Ngay (Đã liên hệ xong)
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center text-xs text-slate-500">
                    <Eye className="h-8 w-8 text-slate-300 mx-auto mb-2" />
                    {isEmergencyOverride
                      ? 'Sau khi xác nhận trách nhiệm, hệ thống tự mở và hiển thị thông tin tại đây; bác sĩ không cần nhập mã yêu cầu.'
                      : 'Mở Gmail, lấy mã OTP 6 số và nhập bên dưới. Mã yêu cầu đã được lưu tự động.'}
                  </div>

                  {isEmergencyOverride ? (
                    requestId && (
                      <button
                        type="button"
                        onClick={() => void executeReveal(requestId)}
                        disabled={isSubmitting}
                        className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Eye className="h-4 w-4" />
                        {isSubmitting ? 'Đang tự động mở...' : 'Thử mở thông tin lại'}
                      </button>
                    )
                  ) : !isOriginalRequester ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                      Hãy quay về tài khoản đã gửi yêu cầu để nhập OTP và mở thông tin.
                    </div>
                  ) : otpUnlockComplete ? (
                    <button
                      type="button"
                      onClick={() => void executeReveal(requestId)}
                      disabled={isSubmitting}
                      className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Eye className="h-4 w-4" />
                      {isSubmitting ? 'Đang giải mã...' : 'OTP đã xác minh - Thử mở thông tin lại'}
                    </button>
                  ) : (
                    <form onSubmit={handleUnlockWithOtp} className="space-y-2">
                      <label className="text-xs font-semibold text-slate-700">Mã OTP 6 số trong Gmail</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        required
                        maxLength={6}
                        pattern="[0-9]{6}"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="Nhập OTP nhận qua Gmail"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-lg font-mono font-bold tracking-widest focus:border-emerald-500 focus:outline-none"
                      />
                      <p className="text-[11px] text-slate-500">
                        {!requestId.trim()
                          ? 'Hãy gửi yêu cầu ở Bước 1 trước.'
                          : otp.length === 6
                          ? 'Đã đủ 6 số; bạn có thể xác minh OTP.'
                          : `Nhập đủ 6 chữ số để bật nút (${otp.length}/6).`}
                      </p>
                      <button
                        type="submit"
                        disabled={isSubmitting || !requestId.trim() || otp.trim().length !== 6}
                        className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-700 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <KeyRound className="h-4 w-4" />
                        {isSubmitting ? 'Đang xác minh OTP...' : 'Xác minh OTP & Mở Thông Tin'}
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-400">
              Cảnh báo: Mọi lượt giải mã đều được ghi vào Audit Log chống lạm dụng dữ liệu nhạy cảm.
            </div>
          </Card>
        </div>

        {/* Unlock History Table (ADMIN only) */}
        {isAdmin && (
          <Card className="p-5 border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Lịch sử yêu cầu &amp; Mở Két Máu Hiếm
              </h3>
              <p className="text-xs text-slate-500">
                Ghi nhận trực tiếp từ cơ sở dữ liệu bao gồm họ tên người mở, số ID, mã bệnh án và lý do cấp cứu
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchUnlockHistory()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {loadingHistory ? 'Đang tải...' : 'Làm mới lịch sử'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                <tr>
                  <th className="py-2 pr-3">Thời gian</th>
                  <th className="py-2 pr-3">Người mở &amp; Số ID</th>
                  <th className="py-2 pr-3">Hồ sơ người hiến</th>
                  <th className="py-2 pr-3">Mã bệnh án</th>
                  <th className="py-2 pr-3">Lý do mở</th>
                  <th className="py-2">Hình thức / Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unlockHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      Chưa có lượt mở két nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  unlockHistory.slice((historyPage - 1) * 5, historyPage * 5).map((item) => (
                    <tr key={item.requestId} className="hover:bg-slate-50/70 align-top">
                      <td className="py-2.5 pr-3 whitespace-nowrap font-mono text-[11px] text-slate-700">
                        {new Date(item.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-2.5 pr-3">
                        {item.nguoiMoHoTen ? (
                          <div>
                            <div className="font-bold text-slate-900">{item.nguoiMoHoTen}</div>
                            {item.nguoiMoId && (
                              <div className="font-mono text-[11px] text-violet-700">
                                ID: {item.nguoiMoId}
                              </div>
                            )}
                            {item.requesterEmail && (
                              <div className="text-[10px] text-slate-400">{item.requesterEmail}</div>
                            )}
                          </div>
                        ) : (
                          <div>
                            <div className="font-semibold text-slate-800">
                              {item.requesterEmail || '—'}
                            </div>
                            {item.hospitalName && (
                              <div className="text-[10px] text-slate-500">{item.hospitalName}</div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold text-slate-900">{item.donorName}</span>
                        {item.nhomMauHiem && (
                          <span className="ml-1.5 inline-flex items-center rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            {item.nhomMauHiem}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-slate-800">
                        {item.maBenhAn}
                      </td>
                      <td className="py-2.5 pr-3 max-w-xs text-slate-700">
                        {item.lyDoMo || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-2.5">
                        <Badge tone={item.trangThai === 'APPROVED' ? 'emerald' : 'amber'}>
                          {item.nguoiMoHoTen
                            ? 'Mở trực tiếp cấp cứu'
                            : item.trangThai === 'APPROVED'
                            ? 'Đã duyệt (OTP)'
                            : item.trangThai}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {unlockHistory.length > 5 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <span className="text-slate-500">
                Trang {historyPage} / {Math.ceil(unlockHistory.length / 5)} (Tổng {unlockHistory.length} lượt)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  Trước
                </button>
                {Array.from({ length: Math.ceil(unlockHistory.length / 5) }, (_, idx) => idx + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setHistoryPage(pageNum)}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      pageNum === historyPage
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={historyPage >= Math.ceil(unlockHistory.length / 5)}
                  onClick={() => setHistoryPage((p) => Math.min(Math.ceil(unlockHistory.length / 5), p + 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
          </Card>
        )}
      </div>
    </div>
  );
}
