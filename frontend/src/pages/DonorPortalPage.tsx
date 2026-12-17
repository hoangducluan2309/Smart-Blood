import {
  Activity,
  Award,
  CalendarCheck,
  CalendarPlus,
  Camera,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  KeyRound,
  Radio,
  Save,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiDownloadBlob, apiRequest, ApiClientError } from '../lib/api';
import {
  computeEffectiveEventStatus,
  formatAccountDisplay,
  isEventExpired,
} from '../lib/formatters';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2BloodBags,
  filterTv2Events,
  isTv2CheckIn,
} from '../lib/tv2DataScope';
import type {
  BloodType,
  DonationEvent,
  DonorHistoryItem,
  DonorHistorySummary,
  DonorProfile,
  DonorRegistrationItem,
  RhFactor,
} from '../types/api';

interface DonorHistoryApiItem {
  historyId: string;
  ngayHien: string;
  theTich: number;
  maSuKien: string;
  tenSuKien: string;
  diaDiem: string;
  maVachTuiMau: string;
  nhomMau?: BloodType | null;
  rhFactor?: RhFactor | null;
  trangThaiTuiMau?: string | null;
}

function formatEventTime(value?: string | null): string {
  if (!value) return '--:--';
  const isoMatch = value.match(/T(\d{2}:\d{2})/);
  if (isoMatch?.[1]) return isoMatch[1];
  const timeMatch = value.match(/^(\d{2}:\d{2})/);
  if (timeMatch?.[1]) return timeMatch[1];
  return value.slice(0, 5);
}

function getMedicalProgressBadge(reg: {
  trangThaiDuyet: 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI';
  buocHienTai?: string | null;
  bloodBagStatus?: string | null;
}): { label: string; className: string } {
  if (reg.trangThaiDuyet === 'CHO_DUYET') {
    return {
      label: 'Chờ duyệt lịch',
      className: 'bg-slate-50 border-slate-200 text-slate-600',
    };
  }
  if (reg.trangThaiDuyet === 'TU_CHOI') {
    return {
      label: 'Không đủ điều kiện',
      className: 'bg-rose-50 border-rose-200 text-rose-700',
    };
  }

  switch (reg.buocHienTai) {
    case 'CHO_XET_NGHIEM':
      return {
        label: 'Chờ xét nghiệm nhanh',
        className: 'bg-amber-50 border-amber-200 text-amber-800',
      };
    case 'CHO_LAY_MAU':
      return {
        label: 'Chờ thu nhận túi máu',
        className: 'bg-rose-50 border-rose-200 text-rose-700',
      };
    case 'TAM_HOAN':
      return {
        label: 'Tạm hoãn',
        className: 'bg-rose-100 border-rose-300 text-rose-800',
      };
    case 'HOAN_THANH':
      switch (reg.bloodBagStatus) {
        case 'QUARANTINE':
          return {
            label: 'Kho cách ly & sàng lọc',
            className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          };
        case 'IN_STOCK':
          return {
            label: 'Đã nhập kho sẵn sàng ✓',
            className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          };
        case 'IN_TRANSIT':
          return {
            label: 'Đang điều phối tới BV',
            className: 'bg-sky-50 border-sky-200 text-sky-700',
          };
        case 'HOSPITAL_RECEIVED':
          return {
            label: 'BV đã tiếp nhận ✓',
            className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          };
        case 'DISCARDED':
          return {
            label: 'Không đạt sàng lọc',
            className: 'bg-rose-50 border-rose-200 text-rose-700',
          };
        case 'EXPIRED':
          return {
            label: 'Hết hạn sử dụng',
            className: 'bg-slate-100 border-slate-200 text-slate-600',
          };
        default:
          return {
            label: 'Kho cách ly & sàng lọc',
            className: 'bg-emerald-50 border-emerald-200 text-emerald-700',
          };
      }
    case 'CHO_KHAM':
    default:
      return {
        label: 'Chờ khám lâm sàng',
        className: 'bg-sky-50 border-sky-200 text-sky-700',
      };
  }
}

export function DonorPortalPage() {
  const { user, donorProfile, updateDonorProfile, refreshProfile } = useAuth();
  const [profile, setProfile] = useState<DonorProfile | null>(donorProfile);
  const [summary, setSummary] = useState<DonorHistorySummary | null>(null);
  const [items, setItems] = useState<DonorHistoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Edit profile state
  const [isEditing, setIsEditing] = useState(false);
  const [editHoTen, setEditHoTen] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editAvatarUrl, setEditAvatarUrl] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password state
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Schedule registrations state
  const [myRegistrations, setMyRegistrations] = useState<
    Array<DonorRegistrationItem & { gioBatDau?: string; gioKetThuc?: string }>
  >([]);
  const [publicEvents, setPublicEvents] = useState<DonationEvent[]>([]);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [healthDeclaration, setHealthDeclaration] = useState('Sức khỏe bình thường, không có tiền sử bệnh tim mạch, không dùng thuốc kháng sinh gần đây');
  const [registering, setRegistering] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasConnectedOnceRef = useRef(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [histRes, profRes, regRes, evRes] = await Promise.all([
        apiRequest<{ summary: unknown; items: DonorHistoryApiItem[] }>(
          '/api/v1/donor/history',
          { query: { limit: 'all' } },
        ),
        apiRequest<DonorProfile>('/api/v1/donor/profile'),
        apiRequest<
          Array<DonorRegistrationItem & { gioBatDau?: string; gioKetThuc?: string }>
        >('/api/v1/donor/my-registrations'),
        apiRequest<DonationEvent[]>('/api/v1/events/public', { auth: false }).catch(() => ({ data: [] })),
      ]);
      const scopedHistory = filterTv2BloodBags(histRes.data.items);
      const lastDonationDate =
        scopedHistory
          .map((item) => item.ngayHien)
          .sort((a, b) => b.localeCompare(a))[0] ?? null;
      const lastDonation = lastDonationDate ? new Date(lastDonationDate) : null;
      const today = new Date();
      const daysSinceLastDonation = lastDonation
        ? Math.max(
            0,
            Math.floor(
              (Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) -
                Date.UTC(
                  lastDonation.getUTCFullYear(),
                  lastDonation.getUTCMonth(),
                  lastDonation.getUTCDate(),
                )) /
                86_400_000,
            ),
          )
        : 0;
      setSummary({
        hoTen: profRes.data.hoTen,
        nhomMau: profRes.data.nhomMau,
        rhFactor: profRes.data.rhFactor,
        tongSoLanHien: scopedHistory.length,
        tongTheTichMl: scopedHistory.reduce((total, item) => total + item.theTich, 0),
        lanHienGanNhat: lastDonationDate,
        soNgayDaQua: daysSinceLastDonation,
        soNgayConLai: lastDonationDate ? Math.max(0, 84 - daysSinceLastDonation) : 0,
        duDieuKienHienLai: !lastDonationDate || daysSinceLastDonation >= 84,
      });
      setItems(
        scopedHistory.map((item): DonorHistoryItem => ({
          id: item.historyId,
          ngayHien: item.ngayHien,
          theTichMl: item.theTich,
          tenSuKien: item.tenSuKien,
          diaDiem: item.diaDiem,
          nhomMau: item.nhomMau,
          rhFactor: item.rhFactor,
          trangThaiTuiMau: item.trangThaiTuiMau,
        })),
      );
      setProfile(profRes.data);
      setEditHoTen(profRes.data.hoTen ?? '');
      setEditPhone(profRes.data.soDienThoai ?? '');
      setEditAddress(profRes.data.diaChi ?? '');
      setEditAvatarUrl(profRes.data.avatarUrl ?? null);
      setMyRegistrations((regRes.data ?? []).filter(isTv2CheckIn));
      const scopedEvents = filterTv2Events(evRes.data ?? []);
      setPublicEvents(scopedEvents);
      const firstOpenEvent =
        scopedEvents.find((ev) => computeEffectiveEventStatus(ev) === 'ACTIVE') ??
        scopedEvents.find((ev) => computeEffectiveEventStatus(ev) === 'UPCOMING');
      setSelectedEventId(firstOpenEvent ? firstOpenEvent.id : '');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải thông tin cá nhân');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Kết nối Socket.IO liên tục trên namespace /donor để đồng bộ trạng thái duyệt & bàn khám theo thời gian thực
  useEffect(() => {
    if (!user || user.vaiTro !== 'REGISTERED_DONOR') {
      return;
    }

    const socket = createNamespaceSocket('/donor');

    socket.on('connect', () => {
      setSocketConnected(true);
      if (hasConnectedOnceRef.current) {
        void loadData();
      }
      hasConnectedOnceRef.current = true;
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('connect_error', () => {
      setSocketConnected(false);
    });

    socket.on(
      'medical:step_updated',
      (payload: { checkInId: string; stt?: number; buocHienTai: string }) => {
        const targetId = payload.checkInId?.toLowerCase();
        let matched = false;
        setMyRegistrations((current) =>
          current.map((reg) => {
            if (reg.id.toLowerCase() !== targetId) return reg;
            matched = true;
            return {
              ...reg,
              buocHienTai: payload.buocHienTai,
              stt: typeof payload.stt === 'number' ? payload.stt : reg.stt,
            };
          }),
        );
        if (
          !matched ||
          payload.buocHienTai === 'TAM_HOAN' ||
          payload.buocHienTai === 'HOAN_THANH'
        ) {
          void loadData();
        }
      },
    );

    socket.on(
      'donor:approval_updated',
      (payload: {
        checkInId: string;
        stt?: number;
        trangThaiDuyet: 'DA_DUYET' | 'TU_CHOI';
        ghiChuDuyet?: string | null;
        buocHienTai?: string;
      }) => {
        const targetId = payload.checkInId?.toLowerCase();
        let matched = false;
        setMyRegistrations((current) =>
          current.map((reg) => {
            if (reg.id.toLowerCase() !== targetId) return reg;
            matched = true;
            return {
              ...reg,
              trangThaiDuyet: payload.trangThaiDuyet,
              ghiChuDuyet: payload.ghiChuDuyet ?? reg.ghiChuDuyet,
              buocHienTai: payload.buocHienTai ?? reg.buocHienTai,
              stt: typeof payload.stt === 'number' ? payload.stt : reg.stt,
            };
          }),
        );
        if (!matched) {
          void loadData();
        }
      },
    );

    socket.on('donor:checkin_submitted', () => {
      void loadData();
    });

    socket.on('donor:bag_status_updated', () => {
      void loadData();
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadData();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      socket.disconnect();
      setSocketConnected(false);
    };
  }, [user, loadData]);

  const handleAvatarFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setError('Vui lòng chọn ảnh định dạng PNG, JPG hoặc WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ảnh gốc tối đa 5MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setError('Không thể xử lý ảnh đại diện trên trình duyệt này.');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        setEditAvatarUrl(compressedDataUrl);
        setError(null);
      };
      img.onerror = () => setError('Tệp ảnh không hợp lệ.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingProfile(true);
    try {
      const updated = await updateDonorProfile({
        hoTen: editHoTen.trim() || undefined,
        soDienThoai: editPhone.trim() || undefined,
        diaChi: editAddress.trim() || undefined,
        avatarUrl: editAvatarUrl,
      });
      setProfile(updated);
      setIsEditing(false);
      setNotice('Cập nhật thông tin cá nhân thành công!');
      await refreshProfile();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật thông tin thất bại');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (newPassword.length < 8) {
      setError('Mật khẩu mới tối thiểu 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Xác nhận mật khẩu mới không khớp.');
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest('/api/v1/auth/change-password', {
        method: 'POST',
        body: {
          matKhauHienTai: currentPassword,
          matKhauMoi: newPassword,
          xacNhanMatKhauMoi: confirmPassword,
        },
      });
      setNotice('Đổi mật khẩu tài khoản thành công!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setIsChangingPassword(false);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Đổi mật khẩu thất bại');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDownloadCert = async (historyId: string) => {
    try {
      const blob = await apiDownloadBlob(`/api/v1/donor/certificate/${historyId}/download`, true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `chung-nhan-hien-mau-${historyId}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tải chứng nhận PDF thất bại');
    }
  };

  const progressPct = summary
    ? Math.min(100, Math.round((summary.soNgayDaQua / 84) * 100))
    : 0;

  const sortedPublicEvents = publicEvents
    .filter((ev) => {
      const status = computeEffectiveEventStatus(ev, nowMs);
      return status === 'ACTIVE' || status === 'UPCOMING';
    })
    .sort((a, b) => {
      const order = { ACTIVE: 0, UPCOMING: 1, COMPLETED: 2, CANCELLED: 3 };
      return (
        order[computeEffectiveEventStatus(a, nowMs)] - order[computeEffectiveEventStatus(b, nowMs)]
      );
    });
  const selectedEvent = publicEvents.find((ev) => ev.id === selectedEventId) ?? null;
  const selectedEventStatus = selectedEvent
    ? computeEffectiveEventStatus(selectedEvent, nowMs)
    : null;
  const isSelectedEventBlocked =
    !selectedEvent || selectedEventStatus === 'COMPLETED' || selectedEventStatus === 'CANCELLED';

  const handleRegisterSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (summary && !summary.duDieuKienHienLai) {
      setModalError(
        `Bạn còn phải chờ ${summary.soNgayConLai} ngày nữa mới đủ khoảng cách tối thiểu 84 ngày.`,
      );
      return;
    }
    if (!selectedEventId || !selectedEvent) {
      setModalError('Vui lòng chọn chiến dịch hiến máu còn trong thời gian đăng ký');
      return;
    }
    if (selectedEventStatus === 'CANCELLED') {
      setModalError('Chiến dịch hiến máu này đã bị hủy.');
      return;
    }
    if (selectedEventStatus === 'COMPLETED') {
      setModalError('Chiến dịch hiến máu này đã quá thời gian đăng ký.');
      return;
    }
    setError(null);
    setModalError(null);
    setNotice(null);
    setRegistering(true);
    try {
      await apiRequest('/api/v1/donor/register-schedule', {
        method: 'POST',
        body: {
          eventId: selectedEventId,
          luongMauDangKy: 350, // Lượng máu mặc định, Bác sĩ sẽ chỉ định lượng thực tế khi khám lâm sàng
          khaiBaoSucKhoe: healthDeclaration.trim(),
        },
      });
      setNotice('Đăng ký lịch hiến máu thành công! Lịch hẹn của bạn đang chờ Hội Chữ Thập Đỏ phê duyệt.');
      setShowRegisterModal(false);
      await loadData();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 403) {
        setModalError('Phiên đăng nhập đã thay đổi ở tab khác hoặc không phải tài khoản Người hiến máu. Vui lòng đăng nhập lại tài khoản Người hiến máu.');
      } else {
        setModalError(err instanceof ApiClientError ? err.message : 'Đăng ký lịch thất bại');
      }
    } finally {
      setRegistering(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Activity className="h-6 w-6 text-rose-600" />
            Hồ sơ Người hiến máu
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Quản lý thông tin cá nhân, theo dõi chu kỳ 84 ngày và tải chứng nhận điện tử PDF
          </p>
        </div>
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* Profile Details Card */}
      {profile && (
        <Card className="p-5 border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 mb-4">
            <div className="flex items-center gap-3">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.hoTen}
                  className="h-12 w-12 rounded-2xl object-cover border border-rose-200 shadow-2xs shrink-0"
                />
              ) : (
                <div className="h-12 w-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <User className="h-6 w-6" />
                </div>
              )}
              <div>
                <h2 className="font-bold text-slate-900 leading-none">{profile.hoTen}</h2>
                <span className="text-xs text-slate-500 mt-1 inline-block">
                  CCCD: <span className="font-mono font-semibold">{profile.cccd}</span>
                  {user?.email && !/^cccd-\d{12}@donor\.smartblood\.local$/i.test(user.email)
                    ? ` • ${formatAccountDisplay(user.email)}`
                    : ''}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile.nhomMau && profile.rhFactor && (
                <BloodGroupPill group={profile.nhomMau} rh={profile.rhFactor} />
              )}
              {profile.laNhomMauHiem && (
                <Badge tone="purple">Máu hiếm (Rh-)</Badge>
              )}
              {!isEditing ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditHoTen(profile.hoTen ?? '');
                    setEditPhone(profile.soDienThoai ?? '');
                    setEditAddress(profile.diaChi ?? '');
                    setEditAvatarUrl(profile.avatarUrl ?? null);
                    setIsChangingPassword(false);
                    setIsEditing(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Sửa thông tin
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Hủy sửa
                </button>
              )}

              {!isChangingPassword ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setIsChangingPassword(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-[#00558F] hover:bg-sky-100 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Đổi mật khẩu
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsChangingPassword(false)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  Đóng đổi MK
                </button>
              )}
            </div>
          </div>

          {!isEditing && !isChangingPassword ? (
            <div className="grid sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Ngày sinh</span>
                <span className="font-medium text-slate-900 mt-0.5 block">
                  {profile.ngaySinh ? profile.ngaySinh.slice(0, 10) : '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Giới tính</span>
                <span className="font-medium text-slate-900 mt-0.5 block">
                  {profile.gioiTinh === 'NAM' ? 'Nam' : profile.gioiTinh === 'NU' ? 'Nữ' : 'Khác'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Số điện thoại</span>
                <span className="font-medium font-mono text-slate-900 mt-0.5 block">
                  {profile.soDienThoai ?? 'Chưa cập nhật'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Địa chỉ</span>
                <span className="font-medium text-slate-900 mt-0.5 block">
                  {profile.diaChi ?? 'Chưa cập nhật'}
                </span>
              </div>
            </div>
          ) : isEditing ? (
            <form onSubmit={handleSaveProfile} className="space-y-4 pt-1">
              {/* Avatar picker */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                {editAvatarUrl ? (
                  <img
                    src={editAvatarUrl}
                    alt="Xem trước ảnh đại diện"
                    className="h-16 w-16 rounded-2xl object-cover border border-rose-200 shadow-2xs shrink-0"
                  />
                ) : (
                  <div className="h-16 w-16 rounded-2xl bg-white border border-dashed border-slate-300 text-slate-400 flex items-center justify-center shrink-0">
                    <User className="h-7 w-7" />
                  </div>
                )}

                <div className="space-y-1.5 flex-1 min-w-[200px]">
                  <div className="text-xs font-semibold text-slate-800">Ảnh đại diện (Avatar)</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shadow-2xs">
                      <Camera className="h-3.5 w-3.5 text-rose-600" />
                      Chọn ảnh từ máy
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleAvatarFileChange}
                        className="sr-only"
                      />
                    </label>
                    {editAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setEditAvatarUrl(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Hỗ trợ PNG, JPG, WEBP (tự động tối ưu kích thước 256×256px).
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên (*)</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={150}
                    value={editHoTen}
                    onChange={(e) => setEditHoTen(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Số điện thoại (*)</label>
                  <input
                    type="tel"
                    pattern="^0[0-9]{9}$"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="0912345678"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Địa chỉ (*)</label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    placeholder="Số 10 Nguyễn Huệ, Biên Hòa, Đồng Nai"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? 'Đang lưu...' : 'Lưu thông tin mới'}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-3 pt-1">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mật khẩu hiện tại (*)
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Nhập mật khẩu hiện tại"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mật khẩu mới (*)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 8 ký tự"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Xác nhận mật khẩu mới (*)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00558F] px-4 py-2 text-xs font-semibold text-white hover:bg-[#004473] disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  {savingPassword ? 'Đang cập nhật...' : 'Cập nhật mật khẩu mới'}
                </button>
              </div>
            </form>
          )}
        </Card>
      )}

      {summary && (
        <div className="grid sm:grid-cols-2 gap-4">
          <Card className="p-5">
            <div className="text-xs text-slate-500">Tổng đóng góp</div>
            <div className="text-2xl font-extrabold tabular-nums text-rose-600 mt-1">
              {summary.tongSoLanHien} lần • {summary.tongTheTichMl} ml
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Lần gần nhất: {summary.lanHienGanNhat ? summary.lanHienGanNhat.slice(0, 10) : 'Chưa có'}
            </div>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Chu kỳ hồi phục 84 ngày</span>
              <Badge tone={summary.duDieuKienHienLai ? 'emerald' : 'amber'}>
                {summary.duDieuKienHienLai
                  ? 'Đủ điều kiện hiến lại'
                  : `Còn ${summary.soNgayConLai} ngày`}
              </Badge>
            </div>
            <div className="mt-3 h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-rose-600 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {summary.soNgayDaQua} / 84 ngày ({progressPct}%)
            </div>
          </Card>
        </div>
      )}

      {/* Khối Đăng ký Lịch & Tiến trình Phê duyệt của Hội Chữ Thập Đỏ */}
      <Card className="p-5 space-y-4 shadow-sm border border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CalendarCheck className="h-5 w-5 text-rose-600" />
                Lịch Hẹn Đăng Ký &amp; Tiến Trình Phê Duyệt Của Hội Chữ Thập Đỏ
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  socketConnected
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
                title="Đồng bộ trạng thái tự động qua Socket.IO"
              >
                <Radio className={`h-2.5 w-2.5 ${socketConnected ? 'animate-pulse' : ''}`} />
                {socketConnected ? 'Trực tuyến' : 'Đang kết nối...'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi kết quả phê duyệt lịch hiến máu từ Hội Chữ Thập Đỏ trước khi đến điểm check-in
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setShowRegisterModal(true);
            }}
            disabled={Boolean(summary && !summary.duDieuKienHienLai)}
            title={
              summary && !summary.duDieuKienHienLai
                ? `Còn ${summary.soNgayConLai} ngày mới đủ chu kỳ 84 ngày`
                : undefined
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CalendarPlus className="h-4 w-4" />
            Đăng ký lịch hiến máu mới
          </button>
        </div>

        {myRegistrations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 bg-slate-50/50">
            Bạn chưa có lịch hẹn hiến máu nào đang đăng ký. Hãy bấm &ldquo;Đăng ký lịch hiến máu mới&rdquo; để chọn sự kiện gần nhất!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 uppercase text-slate-500 text-[11px] bg-slate-50">
                <tr>
                  <th className="py-2.5 px-3">Chiến dịch hiến máu</th>
                  <th className="py-2.5 px-3">Ngày &amp; Giờ hẹn</th>
                  <th className="py-2.5 px-3">Địa điểm</th>
                  <th className="py-2.5 px-3">Thể tích</th>
                  <th className="py-2.5 px-3 text-center">Trạng thái duyệt</th>
                  <th className="py-2.5 px-3 text-center">Tiến trình y tế</th>
                  <th className="py-2.5 px-3 text-right">Mã Check-in</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {myRegistrations.map((reg) => {
                  const medicalBadge = getMedicalProgressBadge(reg);
                  const regExpired = isEventExpired(reg, nowMs);

                  return (
                    <tr
                      key={reg.id}
                      className={
                        regExpired
                          ? 'opacity-55 grayscale-[35%] bg-slate-50/60'
                          : 'hover:bg-slate-50/70'
                      }
                    >
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{reg.tenSuKien}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {reg.maSuKien}
                          {typeof reg.stt === 'number' && reg.stt > 0
                            ? ` • STT #${String(reg.stt).padStart(3, '0')}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        <div>{reg.ngayToChuc?.slice(0, 10)}</div>
                        <div className="text-[11px] text-slate-500">
                          {formatEventTime(reg.gioBatDau)} - {formatEventTime(reg.gioKetThuc)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 max-w-[200px]">
                        <div className="line-clamp-2">{reg.diaDiem}</div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {reg.buocHienTai === 'HOAN_THANH' && reg.theTichThucTe ? (
                          <span className="font-semibold text-rose-700">{reg.theTichThucTe} ml</span>
                        ) : (
                          <span className="text-slate-400 font-medium">---</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {reg.trangThaiDuyet === 'CHO_DUYET' ? (
                          <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-bold text-amber-700 animate-pulse">
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            <span>Chờ duyệt</span>
                          </div>
                        ) : reg.trangThaiDuyet === 'DA_DUYET' ? (
                          <div className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-700">
                            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                            <span>Đã duyệt ✓</span>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <div className="inline-flex items-center gap-1 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-700">
                              <X className="h-3.5 w-3.5 shrink-0" />
                              <span>Từ chối</span>
                            </div>
                            {reg.ghiChuDuyet && (
                              <span className="text-[10px] text-rose-600 max-w-[140px] truncate" title={reg.ghiChuDuyet}>
                                {reg.ghiChuDuyet}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex flex-col items-center gap-1">
                          <span
                            className={`inline-flex items-center justify-center rounded-lg border px-2.5 py-1.5 text-xs font-bold leading-snug ${medicalBadge.className}`}
                          >
                            {medicalBadge.label}
                          </span>
                          {reg.trangThaiDuyet === 'DA_DUYET' &&
                            reg.buocHienTai === 'TAM_HOAN' &&
                            reg.lyDoTamHoan && (
                              <span
                                className="text-[10px] text-rose-600 max-w-[160px] truncate"
                                title={reg.lyDoTamHoan}
                              >
                                {reg.lyDoTamHoan}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right">
                        {reg.trangThaiDuyet === 'DA_DUYET' ? (
                          regExpired ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 cursor-not-allowed whitespace-nowrap">
                              Đã quá thời gian
                            </span>
                          ) : (
                            <Link
                              to={`/checkin/${reg.eventId}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 shadow-2xs whitespace-nowrap"
                            >
                              Check-in ngay <ExternalLink className="h-3 w-3 shrink-0" />
                            </Link>
                          )
                        ) : reg.trangThaiDuyet === 'TU_CHOI' ? (
                          <span className="text-rose-400 text-xs italic">Đã từ chối</span>
                        ) : (
                          <span className="text-slate-400 text-xs italic">Chờ phê duyệt</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-4 overflow-x-auto">
        <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
          <Award className="h-5 w-5 text-amber-500" />
          Lịch sử hiến máu &amp; Chứng nhận
        </h2>
        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-3 pr-4">Ngày hiến</th>
              <th className="py-3 pr-4">Sự kiện &amp; Địa điểm</th>
              <th className="py-3 pr-4">Thể tích</th>
              <th className="py-3 text-right">Chứng nhận</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-8 text-center text-slate-400">
                  Chưa có lịch sử hiến máu
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td className="py-3 pr-4 tabular-nums font-medium">
                    {item.ngayHien?.slice(0, 10)}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-slate-900">{item.tenSuKien}</div>
                    <div className="text-xs text-slate-500">{item.diaDiem}</div>
                  </td>
                  <td className="py-3 pr-4 tabular-nums">{item.theTichMl} ml</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDownloadCert(item.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Tải PDF
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>

      {/* Modal Đăng ký lịch hiến máu mới */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-base text-slate-900">
                <CalendarPlus className="h-5 w-5 text-rose-600" />
                Đăng Ký Lịch Hiến Máu Mới
              </div>
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRegisterSchedule} className="space-y-4">
              {modalError && <Alert tone="error" message={modalError} />}
              {summary && !summary.duDieuKienHienLai && (
                <Alert
                  tone="error"
                  message={`Bạn cần chờ thêm ${summary.soNgayConLai} ngày để đủ khoảng cách tối thiểu 84 ngày giữa hai lần hiến máu.`}
                />
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Chọn chiến dịch hiến máu:
                </label>
                {sortedPublicEvents.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                    Hiện chưa có chiến dịch hiến máu nào đang diễn ra hoặc sắp diễn ra.
                  </div>
                ) : (
                  <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                    {sortedPublicEvents.map((ev) => {
                      const status = computeEffectiveEventStatus(ev, nowMs);
                      const blocked = status === 'COMPLETED' || status === 'CANCELLED';
                      const isSelected = selectedEventId === ev.id && !blocked;
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          disabled={blocked}
                          onClick={() => {
                            if (blocked) return;
                            setSelectedEventId(ev.id);
                            setModalError(null);
                          }}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            blocked
                              ? 'border-slate-200 bg-slate-50 opacity-50 grayscale-[45%] cursor-not-allowed'
                              : isSelected
                                ? 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-200 cursor-pointer'
                                : 'border-slate-200 bg-white hover:border-rose-300 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-bold text-slate-900">{ev.tenSuKien}</div>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                status === 'CANCELLED'
                                  ? 'bg-rose-100 text-rose-700'
                                  : status === 'COMPLETED'
                                    ? 'bg-slate-200 text-slate-600'
                                    : status === 'UPCOMING'
                                      ? 'bg-sky-100 text-sky-700'
                                      : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {status === 'CANCELLED'
                                ? 'Đã hủy'
                                : status === 'COMPLETED'
                                  ? 'Đã quá hạn'
                                  : status === 'UPCOMING'
                                    ? 'Sắp diễn ra'
                                    : 'Đang diễn ra'}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-600">
                            {ev.ngayToChuc?.slice(0, 10)} • {formatEventTime(ev.gioBatDau)} –{' '}
                            {formatEventTime(ev.gioKetThuc)} • {ev.diaDiem}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Khai báo sức khỏe &amp; tiền sử sơ bộ:
                </label>
                <textarea
                  rows={3}
                  value={healthDeclaration}
                  onChange={(e) => setHealthDeclaration(e.target.value)}
                  placeholder="Khai báo tình trạng sức khỏe, có đang dùng thuốc hay mắc bệnh mãn tính không..."
                  className="w-full rounded-xl border border-slate-300 p-3 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 p-3 text-[11px] text-rose-800 leading-relaxed">
                ℹ️ Sau khi gửi đăng ký, cán bộ Hội Chữ Thập Đỏ sẽ xem xét hồ sơ và phê duyệt lịch hẹn trong mục <strong>&ldquo;Duyệt lịch&rdquo;</strong>. Bạn sẽ nhận được xác nhận lịch hẹn kèm mã check-in trực tuyến.
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={
                    registering ||
                    isSelectedEventBlocked ||
                    Boolean(summary && !summary.duDieuKienHienLai)
                  }
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {registering ? 'Đang gửi đăng ký...' : 'Xác nhận gửi đăng ký'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
