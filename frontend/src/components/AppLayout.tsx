import {
  Activity,
  Ambulance,
  Bell,
  CalendarCheck,
  CalendarDays,
  Droplets,
  HeartPulse,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { createNamespaceSocket } from '../lib/socket';
import type { DispatchItem, UserRole } from '../types/api';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Activity;
  roles: UserRole[];
}

const NAV_ITEMS: NavItem[] = [
  {
    to: '/app/dashboard',
    label: 'Điều phối chiến dịch',
    icon: LayoutDashboard,
    roles: ['ADMIN'],
  },
  {
    to: '/app/events',
    label: 'Quản lý chiến dịch & QR',
    icon: CalendarDays,
    roles: ['ADMIN', 'RED_CROSS_STAFF'],
  },
  {
    to: '/app/approvals',
    label: 'Duyệt lịch đăng ký',
    icon: CalendarCheck,
    roles: ['ADMIN', 'RED_CROSS_STAFF'],
  },
  {
    to: '/app/medical',
    label: 'Khám & Lấy máu',
    icon: HeartPulse,
    roles: ['ADMIN', 'HOSPITAL_STAFF', 'RED_CROSS_STAFF'],
  },
  {
    to: '/app/hospital',
    label: 'Bệnh viện & Điều phối',
    icon: Ambulance,
    roles: ['ADMIN', 'RED_CROSS_STAFF', 'HOSPITAL_STAFF'],
  },
  {
    to: '/app/inventory',
    label: 'Kho máu & FEFO',
    icon: Droplets,
    roles: ['ADMIN', 'HOSPITAL_STAFF'],
  },
  {
    to: '/app/vault',
    label: 'Két máu hiếm',
    icon: Lock,
    roles: ['ADMIN', 'HOSPITAL_STAFF'],
  },
  {
    to: '/app/admin/users',
    label: 'Quản lý tài khoản',
    icon: Users,
    roles: ['ADMIN'],
  },
  {
    to: '/app/donor',
    label: 'Hồ sơ hiến máu',
    icon: Activity,
    roles: ['REGISTERED_DONOR'],
  },
];

interface RedAlertPayload {
  emergencyId?: string;
  hospitalId?: string;
  tenBenhVien?: string;
  maBenhAn?: string;
  nhomMauCan?: string;
  rhFactor?: string;
  soLuongTui?: number;
  mucDoKhan?: string;
}

interface IncomingDeliveryPayload {
  dispatchId: string;
  destinationHospitalId: string;
  tenBenhVienXuat: string;
  tenBenhVien: string;
  bloodType: string;
  rhFactor: string;
  bloodGroups?: string;
  units: number;
  bienSoXe: string;
  taiXeHotline: string;
  bags?: string[];
}

interface IncomingDeliveryNotification extends IncomingDeliveryPayload {
  read: boolean;
}

const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin',
  RED_CROSS_STAFF: 'Nhân viên y tế / Hội chữ thập đỏ',
  HOSPITAL_STAFF: 'Bệnh viện',
  REGISTERED_DONOR: 'Người hiến máu (User)',
};

const KNOWN_HOSPITALS: Record<string, string> = {
  '11111111-1111-1111-1111-111111111101': 'Bệnh viện Đa khoa Đồng Nai',
  '11111111-1111-1111-1111-111111111102': 'Bệnh viện Đa khoa Thống Nhất',
  '11111111-1111-1111-1111-111111111103': 'Bệnh viện Nhi đồng Đồng Nai',
  '11111111-1111-1111-1111-111111111104': 'Bệnh viện Đa khoa KV Long Khánh',
  '11111111-1111-1111-1111-111111111105': 'Bệnh viện Đa khoa KV Định Quán',
};

function toIncomingDeliveryNotification(dispatch: DispatchItem): IncomingDeliveryNotification {
  const bloodGroups = dispatch.nhomMauList
    ?.split(',')
    .map((group) => group.trim())
    .filter(Boolean)
    .filter((group, index, groups) => groups.indexOf(group) === index)
    .join(', ');

  return {
    dispatchId: dispatch.id,
    destinationHospitalId: dispatch.hospitalId,
    tenBenhVienXuat: dispatch.tenBenhVienXuat || 'Kho Trung tâm Hội Chữ Thập Đỏ',
    tenBenhVien: dispatch.tenBenhVien || 'Bệnh viện',
    bloodType: '',
    rhFactor: '',
    bloodGroups,
    units: Math.max(0, dispatch.soTuiMau - (dispatch.soTuiDaNhan ?? 0)),
    bienSoXe: dispatch.bienSoXe,
    taiXeHotline: dispatch.taiXeHotline,
    bags: dispatch.maVachTuiMauList?.split(',') ?? [],
    read: false,
  };
}

export function AppLayout() {
  const { user, logout, hospitalProfile } = useAuth();
  const navigate = useNavigate();
  const [redAlert, setRedAlert] = useState<RedAlertPayload | null>(null);
  const [incomingDeliveries, setIncomingDeliveries] = useState<IncomingDeliveryNotification[]>([]);
  const [isIncomingDeliveriesOpen, setIsIncomingDeliveriesOpen] = useState(false);
  const [incomingDeliveryError, setIncomingDeliveryError] = useState<string | null>(null);
  const [hasToolbarRefreshHandler, setHasToolbarRefreshHandler] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toolbarRefreshHandler = useRef<(() => void) | null>(null);
  const unreadIncomingCount = incomingDeliveries.filter((delivery) => !delivery.read).length;

  const hospitalName =
    hospitalProfile?.tenBenhVien ||
    (user?.hospitalId ? KNOWN_HOSPITALS[user.hospitalId] : null);
  const redAlertDispatchPath = redAlert?.emergencyId
    ? `/app/hospital?${new URLSearchParams({
        emergencyId: redAlert.emergencyId,
        hospitalId: redAlert.hospitalId ?? '',
        bloodType: redAlert.nhomMauCan ?? '',
        rhFactor: redAlert.rhFactor ?? '',
        units: String(redAlert.soLuongTui ?? 1),
      }).toString()}`
    : '/app/hospital';
  const setToolbarRefreshHandler = useCallback((handler: (() => void) | null) => {
    toolbarRefreshHandler.current = handler;
    setHasToolbarRefreshHandler(Boolean(handler));
  }, []);

  useEffect(() => {
    if (!user || user.vaiTro === 'REGISTERED_DONOR') {
      return;
    }
    const socket = createNamespaceSocket('/emergency');
    socket.on('emergency:red_alert', (payload: RedAlertPayload) => {
      setRedAlert(payload);
    });

    const medicalSocket = createNamespaceSocket('/medical');
    if (user.vaiTro === 'RED_CROSS_STAFF') {
      medicalSocket.on(
        'donor:checkin_submitted',
        (payload: { checkInId: string; hoTen: string; stt: number; thoiGianCheckIn?: string }) => {
          setIncomingDeliveries((current) => {
            const notifId = `reg-${payload.checkInId}`;
            if (current.some((item) => item.dispatchId === notifId)) return current;
            return [
              {
                dispatchId: notifId,
                destinationHospitalId: '',
                destinationHospitalName: `Đơn đăng ký mới: ${payload.hoTen} (STT #${payload.stt})`,
                bienSoXe: 'Chờ duyệt lịch',
                taiXeHotline: 'Duyệt đăng ký',
                totalBags: 1,
                totalVolumeMl: 0,
                thoiGianXuatKho: payload.thoiGianCheckIn ?? new Date().toISOString(),
                read: false,
              },
              ...current,
            ].slice(0, 8);
          });
        },
      );

      void apiRequest<{ id: string; hoTen: string; stt: number; thoiGianCheckIn: string; trangThaiDuyet: string }[]>(
        '/api/v1/events/approvals',
        { query: { trangThaiDuyet: 'CHO_DUYET' } },
      )
        .then(({ data }) => {
          const pendingRegs = data
            .filter((reg) => reg.trangThaiDuyet === 'CHO_DUYET')
            .slice(0, 5)
            .map((reg) => ({
              dispatchId: `reg-${reg.id}`,
              destinationHospitalId: '',
              destinationHospitalName: `Đơn chờ duyệt: ${reg.hoTen} (STT #${reg.stt})`,
              bienSoXe: 'Chờ duyệt lịch',
              taiXeHotline: 'Duyệt đăng ký',
              totalBags: 1,
              totalVolumeMl: 0,
              thoiGianXuatKho: reg.thoiGianCheckIn,
              read: false,
            }));

          if (pendingRegs.length > 0) {
            setIncomingDeliveries((current) => {
              const existingIds = new Set(current.map((item) => item.dispatchId));
              const fresh = pendingRegs.filter((item) => !existingIds.has(item.dispatchId));
              return [...fresh, ...current].slice(0, 8);
            });
          }
        })
        .catch(() => {
          // ignore if endpoint unavailable
        });
    }

    const hospSocket = createNamespaceSocket('/hospital');
    hospSocket.on('hospital:dispatch_created', (payload: IncomingDeliveryPayload) => {
      const isHospitalMatch =
        user.vaiTro === 'HOSPITAL_STAFF' &&
        user.hospitalId?.toLowerCase() === payload.destinationHospitalId?.toLowerCase();
      const isRedCross = user.vaiTro === 'RED_CROSS_STAFF';

      if (isHospitalMatch || isRedCross) {
        setIncomingDeliveries((current) => {
          if (current.some((delivery) => delivery.dispatchId === payload.dispatchId)) return current;
          return [{ ...payload, read: false }, ...current].slice(0, 8);
        });
      }
    });

    if ((user.vaiTro === 'HOSPITAL_STAFF' && user.hospitalId) || user.vaiTro === 'RED_CROSS_STAFF') {
      void apiRequest<DispatchItem[]>('/api/v1/hospital/dispatches', {
        query: { limit: 'all' },
      })
        .then(({ data }) => {
          const pending = data
            .filter(
              (dispatch) =>
                (user.vaiTro === 'RED_CROSS_STAFF' ||
                  dispatch.hospitalId?.toLowerCase() === user.hospitalId?.toLowerCase()) &&
                (dispatch.trangThaiGiao === 'IN_TRANSIT' ||
                  dispatch.trangThaiGiao === 'PARTIAL_RECEIVED') &&
                dispatch.soTuiMau > (dispatch.soTuiDaNhan ?? 0),
            )
            .map(toIncomingDeliveryNotification);
          const pendingIds = new Set(pending.map((dispatch) => dispatch.dispatchId));

          setIncomingDeliveryError(null);
          setIncomingDeliveries((current) => {
            const existingById = new Map(current.map((dispatch) => [dispatch.dispatchId, dispatch]));
            const currentEventsNotInResponse = current.filter(
              (dispatch) => !pendingIds.has(dispatch.dispatchId),
            );
            const pendingWithReadState = pending.map((dispatch) => ({
              ...dispatch,
              read: existingById.get(dispatch.dispatchId)?.read ?? false,
            }));
            return [...currentEventsNotInResponse, ...pendingWithReadState].slice(0, 8);
          });
        })
        .catch((error: unknown) => {
          setIncomingDeliveryError(
            error instanceof ApiClientError
              ? error.message
              : 'Không thể tải các chuyến điều phối đang chờ tiếp nhận.',
          );
        });
    }

    return () => {
      socket.disconnect();
      medicalSocket.disconnect();
      hospSocket.disconnect();
    };
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const visibleNav = NAV_ITEMS.filter((item) => user && item.roles.includes(user.vaiTro));

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col md:flex-row">
      <aside className="w-full md:w-64 bg-white text-slate-700 border-b md:border-b-0 md:border-r border-slate-200 flex flex-col shrink-0 md:min-h-screen shadow-xs">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-white to-[#F0F7FF]">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-[#D31820] flex items-center justify-center shadow-xs">
              <Droplets className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="font-extrabold text-[#00558F] tracking-tight leading-none">SmartBlood</div>
              <div className="text-[11px] text-[#D31820] font-semibold mt-0.5">Điều phối hiến máu</div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileNavOpen((open) => !open)}
            className="md:hidden rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Mở menu điều hướng"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        <nav className={`${mobileNavOpen ? 'block' : 'hidden'} md:block flex-1 px-2.5 py-3 space-y-1 overflow-y-auto`}>
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileNavOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                    isActive
                      ? 'bg-[#D31820] text-white font-semibold shadow-xs'
                      : 'text-slate-700 hover:bg-[#EFF6FF] hover:text-[#00558F]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {user && (
          <div className={`${mobileNavOpen ? 'block' : 'hidden'} md:block p-3 border-t border-slate-200 bg-[#F8FAFC]`}>
            <div className="text-xs font-bold text-slate-900 truncate">{user.email}</div>
            <div className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span>{ROLE_LABELS[user.vaiTro]}</span>
              {user.laNguoiPheDuyet && (
                <span className="rounded bg-amber-100 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  Phê duyệt
                </span>
              )}
            </div>
            {user.vaiTro === 'HOSPITAL_STAFF' && hospitalName && (
              <div className="text-[11px] font-semibold text-[#00558F] bg-sky-50 border border-sky-200 rounded px-2 py-0.5 mt-1.5 truncate">
                🏥 {hospitalName}
              </div>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-[#D31820] hover:border-rose-200 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        )}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {redAlert && (
          <div className="bg-red-700 text-white px-4 py-2 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <ShieldAlert className="h-5 w-5 shrink-0" />
              <span>
                BÁO ĐỘNG ĐỎ CẤP CỨU: Cần {redAlert.soLuongTui ?? '?'} túi nhóm{' '}
                {redAlert.nhomMauCan}
                {redAlert.rhFactor} tại {redAlert.tenBenhVien ?? 'bệnh viện'} ({redAlert.mucDoKhan})
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to={redAlertDispatchPath}
                onClick={() => setRedAlert(null)}
                className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-red-800 hover:bg-red-50"
              >
                {user?.vaiTro === 'ADMIN' || user?.vaiTro === 'RED_CROSS_STAFF'
                  ? 'Điều phối SOS theo FEFO'
                  : 'Mở Bệnh viện & Điều phối'}
              </Link>
              <button
                type="button"
                onClick={() => setRedAlert(null)}
                className="text-xs text-red-100 hover:text-white underline cursor-pointer"
              >
                Ẩn
              </button>
            </div>
          </div>
        )}

        {(user?.vaiTro === 'HOSPITAL_STAFF' || user?.vaiTro === 'RED_CROSS_STAFF') && (
          <div
            className={`fixed right-3 z-50 flex items-center gap-2 md:right-5 ${
              redAlert ? 'top-12' : 'top-3'
            }`}
          >
            <div className="flex items-center gap-2">
              {hasToolbarRefreshHandler && (
                <button
                  type="button"
                  onClick={() => toolbarRefreshHandler.current?.()}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <RefreshCw className="h-4 w-4" />
                  Làm mới
                </button>
              )}
              <div className="relative">
              {isIncomingDeliveriesOpen && (
                <section
                  aria-label="Thông báo điều phối máu đến"
                  className="absolute right-0 top-14 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
                >
                  <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-bold text-slate-900">
                      {user?.vaiTro === 'RED_CROSS_STAFF' ? 'Thông báo hệ thống' : 'Điều phối máu đến'}
                    </h2>
                    <div className="flex items-center gap-2">
                      {incomingDeliveries.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setIncomingDeliveries([])}
                          className="text-xs font-medium text-slate-500 hover:text-slate-900"
                        >
                          Xóa
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsIncomingDeliveriesOpen(false)}
                        aria-label="Đóng thông báo"
                        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </header>
                  <div className="max-h-[60vh] space-y-3 overflow-y-auto p-3">
                    {incomingDeliveryError ? (
                      <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                        {incomingDeliveryError}
                      </p>
                    ) : incomingDeliveries.length === 0 ? (
                      <p className="px-1 py-3 text-center text-sm text-slate-500">
                        Chưa có chuyến điều phối mới.
                      </p>
                    ) : (
                      incomingDeliveries.map((delivery) => (
                        <article
                          key={delivery.dispatchId}
                          className={`rounded-lg border p-3 transition ${
                            delivery.read
                              ? 'border-slate-200 bg-slate-50 opacity-30 grayscale'
                              : 'border-amber-200 bg-amber-50'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setIncomingDeliveries((current) =>
                                current.map((item) =>
                                  item.dispatchId === delivery.dispatchId
                                    ? { ...item, read: true }
                                    : item,
                                ),
                              )
                            }
                            aria-pressed={delivery.read}
                            className="block w-full text-left"
                          >
                            <span className="block text-xs font-bold text-slate-900">
                              {delivery.dispatchId.startsWith('reg-')
                                ? 'Đơn đăng ký hiến máu mới'
                                : `Chuyến hàng đến ${delivery.tenBenhVien}`}
                            </span>
                            <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                              {delivery.dispatchId.startsWith('reg-') ? (
                                <>
                                  {delivery.destinationHospitalName || 'Người hiến mới đăng ký'}
                                  <br />
                                  Trạng thái: Chờ duyệt lịch
                                </>
                              ) : (
                                <>
                                  {delivery.tenBenhVienXuat} → {delivery.tenBenhVien}
                                  <br />
                                  {delivery.units} túi nhóm{' '}
                                  {delivery.bloodGroups || `${delivery.bloodType}${delivery.rhFactor}`}
                                  {' · '}Xe {delivery.bienSoXe}
                                </>
                              )}
                            </span>
                            <span className="mt-1 block text-[10px] text-slate-500">
                              {delivery.read ? 'Đã xem' : 'Bấm để đánh dấu đã xem'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIncomingDeliveries((current) =>
                                current.map((item) =>
                                  item.dispatchId === delivery.dispatchId
                                    ? { ...item, read: true }
                                    : item,
                                ),
                              );
                              setIsIncomingDeliveriesOpen(false);
                              navigate(
                                delivery.dispatchId.startsWith('reg-')
                                  ? '/app/approvals'
                                  : '/app/hospital#dispatch-history-section',
                              );
                            }}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            <PackageCheck className="h-3.5 w-3.5" />
                            {delivery.dispatchId.startsWith('reg-')
                              ? 'Mở Duyệt lịch đăng ký'
                              : 'Mở lịch sử tiếp nhận'}
                          </button>
                        </article>
                      ))
                    )}
                  </div>
                </section>
              )}
              <button
                type="button"
                aria-label={`Thông báo điều phối${unreadIncomingCount ? `, ${unreadIncomingCount} chưa đọc` : ''}`}
                aria-expanded={isIncomingDeliveriesOpen}
                onClick={() => setIsIncomingDeliveriesOpen((open) => !open)}
                className="relative flex h-11 w-11 items-center justify-center rounded-full bg-rose-600 text-white shadow-md shadow-rose-200 transition hover:bg-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2"
              >
                <Bell className={`h-5 w-5 ${unreadIncomingCount > 0 ? 'animate-pulse' : ''}`} />
                {unreadIncomingCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-700 px-1 text-[10px] font-bold text-white">
                    {unreadIncomingCount > 9 ? '9+' : unreadIncomingCount}
                  </span>
                )}
              </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 p-3 md:p-5 max-w-screen-2xl w-full mx-auto">
          <Outlet context={{ setToolbarRefreshHandler }} />
        </main>
      </div>
    </div>
  );
}
