import {
  Activity,
  Ambulance,
  Bell,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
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
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { formatAccountDisplay } from '../lib/formatters';
import {
  NOTIFICATION_READ_EVENT,
  buildSosResponseNotificationId,
  clearNotificationIds,
  dismissSosBannerIds,
  getClearedNotificationIds,
  getDismissedSosBannerIds,
  getReadNotificationIds,
  isNotificationRead,
  markNotificationIdsRead,
} from '../lib/notificationReadStore';
import { createNamespaceSocket } from '../lib/socket';
import type { DispatchItem, EmergencyRequestRecord, UserRole } from '../types/api';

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
  createdAt?: string;
}

interface IncomingDeliveryPayload {
  dispatchId: string;
  destinationHospitalId: string;
  destinationHospitalName?: string;
  tenBenhVienXuat: string;
  tenBenhVien: string;
  bloodType: string;
  rhFactor: string;
  bloodGroups?: string;
  units: number;
  bienSoXe: string;
  taiXeHotline: string;
  bags?: string[];
  totalBags?: number;
  totalVolumeMl?: number;
  thoiGianXuatKho?: string;
  kind?: 'sos' | 'sos_response' | 'registration' | 'dispatch';
  emergencyId?: string;
  maBenhAn?: string;
  mucDoKhan?: string;
  phanHoiKhoMau?: 'CON_MAU' | 'HET_MAU';
  ghiChuPhanHoi?: string | null;
  actionPath?: string;
}

interface EmergencyUpdatedSocketPayload {
  emergencyId?: string;
  hospitalId?: string;
  tenBenhVien?: string;
  maBenhAn?: string;
  nhomMauCan?: string;
  rhFactor?: string;
  soLuongTui?: number;
  mucDoKhan?: string;
  trangThaiXuLy?: string;
  phanHoiKhoMau?: 'CON_MAU' | 'HET_MAU' | null;
  ghiChuPhanHoi?: string | null;
  thoiGianPhanHoi?: string | null;
  nguoiPhanHoiEmail?: string | null;
}

interface HospitalSosResponseBanner {
  notificationId: string;
  emergencyId: string;
  maBenhAn: string;
  nhomMauCan: string;
  rhFactor: string;
  soLuongTui: number;
  phanHoiKhoMau: 'CON_MAU' | 'HET_MAU';
  ghiChuPhanHoi?: string | null;
  nguoiPhanHoiEmail?: string | null;
}

interface IncomingDeliveryNotification extends IncomingDeliveryPayload {
  read: boolean;
}

function buildSosDispatchPath(alert: RedAlertPayload): string {
  if (!alert.emergencyId) return '/app/hospital';
  return `/app/hospital?${new URLSearchParams({
    emergencyId: alert.emergencyId,
    hospitalId: alert.hospitalId ?? '',
    bloodType: alert.nhomMauCan ?? '',
    rhFactor: alert.rhFactor ?? '',
    units: String(alert.soLuongTui ?? 1),
  }).toString()}`;
}

function toSosNotification(alert: RedAlertPayload): IncomingDeliveryNotification {
  const emergencyId = (alert.emergencyId ?? `${Date.now()}`).toLowerCase();
  return {
    dispatchId: `sos-${emergencyId}`,
    kind: 'sos',
    emergencyId,
    destinationHospitalId: alert.hospitalId ?? '',
    destinationHospitalName: alert.tenBenhVien ?? 'Bệnh viện',
    tenBenhVienXuat: 'Báo động đỏ SOS',
    tenBenhVien: alert.tenBenhVien ?? 'Bệnh viện',
    bloodType: alert.nhomMauCan ?? '',
    rhFactor: alert.rhFactor ?? '',
    units: alert.soLuongTui ?? 1,
    bienSoXe: alert.mucDoKhan === 'NGUY_CAP' ? 'NGUY CẤP' : 'RẤT KHẨN',
    taiXeHotline: alert.maBenhAn ?? '',
    maBenhAn: alert.maBenhAn,
    mucDoKhan: alert.mucDoKhan,
    actionPath: buildSosDispatchPath(alert),
    thoiGianXuatKho: alert.createdAt ?? new Date().toISOString(),
    read: false,
  };
}

function playSosAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.19;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.17);
    });
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Trình duyệt chưa có tương tác người dùng để phát âm thanh
  }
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
    kind: 'dispatch',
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

function toSosResponseNotification(
  payload: EmergencyUpdatedSocketPayload & {
    emergencyId: string;
    phanHoiKhoMau: 'CON_MAU' | 'HET_MAU';
  },
): IncomingDeliveryNotification {
  return {
    dispatchId: buildSosResponseNotificationId(
      payload.emergencyId,
      payload.phanHoiKhoMau,
      payload.thoiGianPhanHoi,
    ),
    kind: 'sos_response',
    emergencyId: payload.emergencyId,
    destinationHospitalId: payload.hospitalId ?? '',
    destinationHospitalName: payload.tenBenhVien ?? 'Bệnh viện',
    tenBenhVienXuat: 'Hội Chữ thập đỏ',
    tenBenhVien: payload.tenBenhVien ?? 'Bệnh viện',
    bloodType: payload.nhomMauCan ?? '',
    rhFactor: payload.rhFactor ?? '',
    units: payload.soLuongTui ?? 1,
    bienSoXe: payload.phanHoiKhoMau === 'CON_MAU' ? 'CÒN MÁU' : 'HẾT MÁU',
    taiXeHotline: payload.nguoiPhanHoiEmail ?? '',
    maBenhAn: payload.maBenhAn,
    mucDoKhan: payload.mucDoKhan,
    phanHoiKhoMau: payload.phanHoiKhoMau,
    ghiChuPhanHoi: payload.ghiChuPhanHoi ?? null,
    actionPath: '/app/hospital#hospital-sos-list',
    thoiGianXuatKho: payload.thoiGianPhanHoi ?? new Date().toISOString(),
    read: false,
  };
}

function sortNotificationsUnreadFirst(
  items: readonly IncomingDeliveryNotification[],
): IncomingDeliveryNotification[] {
  const unread: IncomingDeliveryNotification[] = [];
  const read: IncomingDeliveryNotification[] = [];
  for (const item of items) {
    if (item.read) {
      read.push(item);
    } else {
      unread.push(item);
    }
  }
  return [...unread, ...read];
}

export function AppLayout() {
  const { user, logout, hospitalProfile } = useAuth();
  const navigate = useNavigate();
  const [activeSosAlerts, setActiveSosAlerts] = useState<RedAlertPayload[]>([]);
  const [sosBannerDismissed, setSosBannerDismissed] = useState(false);
  const [respondingBannerSosId, setRespondingBannerSosId] = useState<string | null>(null);
  const [hospitalSosBanner, setHospitalSosBanner] = useState<HospitalSosResponseBanner | null>(null);
  const [incomingDeliveries, setIncomingDeliveries] = useState<IncomingDeliveryNotification[]>([]);
  const [isIncomingDeliveriesOpen, setIsIncomingDeliveriesOpen] = useState(false);
  const [incomingDeliveryError, setIncomingDeliveryError] = useState<string | null>(null);
  const [hasToolbarRefreshHandler, setHasToolbarRefreshHandler] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const toolbarRefreshHandler = useRef<(() => void) | null>(null);
  const unreadIncomingCount = incomingDeliveries.filter((delivery) => !delivery.read).length;
  const unreadSosCount = incomingDeliveries.filter(
    (delivery) => (delivery.kind === 'sos' || delivery.kind === 'sos_response') && !delivery.read,
  ).length;
  const latestRedAlert = activeSosAlerts[0] ?? null;
  const showSosHeaderBanner =
    (user?.vaiTro === 'RED_CROSS_STAFF' || user?.vaiTro === 'ADMIN') &&
    activeSosAlerts.length > 0 &&
    !sosBannerDismissed;
  const showHospitalResponseBanner =
    user?.vaiTro === 'HOSPITAL_STAFF' && hospitalSosBanner !== null;
  const hasTopStickyBanner = showSosHeaderBanner || showHospitalResponseBanner;

  const hospitalName =
    hospitalProfile?.tenBenhVien ||
    (user?.hospitalId ? KNOWN_HOSPITALS[user.hospitalId] : null);
  const redAlertDispatchPath = latestRedAlert ? buildSosDispatchPath(latestRedAlert) : '/app/hospital';
  const sosMarqueeText = activeSosAlerts
    .map((alert) => {
      const level = alert.mucDoKhan === 'NGUY_CAP' ? 'NGUY CẤP' : 'RẤT KHẨN';
      const casePart = alert.maBenhAn ? ` (Mã BA: ${alert.maBenhAn})` : '';
      return `🚨 BÁO ĐỘNG ĐỎ [${level}]: ${alert.tenBenhVien ?? 'Bệnh viện'} cần gấp ${alert.soLuongTui ?? '?'} túi máu ${alert.nhomMauCan ?? ''}${alert.rhFactor ?? ''}${casePart} — Đề nghị Hội Chữ Thập Đỏ điều phối FEFO ngay!`;
    })
    .join('     •     ');
  const setToolbarRefreshHandler = useCallback((handler: (() => void) | null) => {
    toolbarRefreshHandler.current = handler;
    setHasToolbarRefreshHandler(Boolean(handler));
  }, []);

  const markNotificationsRead = useCallback(
    (notificationIds: readonly string[]) => {
      if (notificationIds.length === 0) return;
      markNotificationIdsRead(user?.userId, notificationIds);
      const readSet = new Set(notificationIds.map((id) => id.trim().toLowerCase()));
      setIncomingDeliveries((current) =>
        sortNotificationsUnreadFirst(
          current.map((item) =>
            readSet.has(item.dispatchId.trim().toLowerCase()) ? { ...item, read: true } : item,
          ),
        ),
      );
      setHospitalSosBanner((current) =>
        current && readSet.has(current.notificationId.trim().toLowerCase()) ? null : current,
      );
    },
    [user?.userId],
  );

  const clearNotificationsFromBell = useCallback(
    (notificationIds: readonly string[]) => {
      if (notificationIds.length === 0) return;
      markNotificationIdsRead(user?.userId, notificationIds);
      clearNotificationIds(user?.userId, notificationIds);
      const clearedSet = new Set(notificationIds.map((id) => id.trim().toLowerCase()));
      setIncomingDeliveries((current) =>
        current.filter((item) => !clearedSet.has(item.dispatchId.trim().toLowerCase())),
      );
      setHospitalSosBanner((current) =>
        current && clearedSet.has(current.notificationId.trim().toLowerCase()) ? null : current,
      );
    },
    [user?.userId],
  );

  useEffect(() => {
    if (!user?.userId) return;
    const currentUserKey = user.userId.trim().toLowerCase();
    const syncReadFromStore = () => {
      const readIds = getReadNotificationIds(user.userId);
      const clearedIds = getClearedNotificationIds(user.userId);
      setIncomingDeliveries((current) =>
        sortNotificationsUnreadFirst(
          current
            .filter((item) => !clearedIds.has(item.dispatchId.trim().toLowerCase()))
            .map((item) =>
              readIds.has(item.dispatchId.trim().toLowerCase()) ? { ...item, read: true } : item,
            ),
        ),
      );
      setHospitalSosBanner((current) =>
        current &&
        (readIds.has(current.notificationId.trim().toLowerCase()) ||
          clearedIds.has(current.notificationId.trim().toLowerCase()))
          ? null
          : current,
      );
    };
    const handleReadEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: string }>).detail;
      if (detail?.userId && detail.userId !== currentUserKey) return;
      syncReadFromStore();
    };
    window.addEventListener(NOTIFICATION_READ_EVENT, handleReadEvent);
    window.addEventListener('storage', syncReadFromStore);
    return () => {
      window.removeEventListener(NOTIFICATION_READ_EVENT, handleReadEvent);
      window.removeEventListener('storage', syncReadFromStore);
    };
  }, [user?.userId]);

  useEffect(() => {
    if (!user || user.vaiTro === 'REGISTERED_DONOR') {
      return;
    }

    const isRedCrossOrAdmin = user.vaiTro === 'RED_CROSS_STAFF' || user.vaiTro === 'ADMIN';
    const socketsToClose: Array<{ disconnect: () => void }> = [];

    const loadPendingSosAlerts = () => {
      if (!isRedCrossOrAdmin) return;
      void apiRequest<EmergencyRequestRecord[]>('/api/v1/hospital/emergency-requests')
        .then(({ data }) => {
          const readIds = getReadNotificationIds(user.userId);
          const clearedIds = getClearedNotificationIds(user.userId);
          const dismissedBannerIds = getDismissedSosBannerIds(user.userId);
          const pending = (data ?? [])
            .filter(
              (item) =>
                item.trangThaiXuLy === 'PENDING' &&
                !/^BA-WS-911$/i.test(item.maBenhAn ?? ''),
            )
            .slice(0, 6);
          const mappedAlerts: RedAlertPayload[] = pending.map((item) => ({
            emergencyId: item.id,
            hospitalId: item.hospitalId,
            tenBenhVien: item.tenBenhVien,
            maBenhAn: item.maBenhAn,
            nhomMauCan: item.nhomMauCan,
            rhFactor: item.rhFactor,
            soLuongTui: item.soLuongTui,
            mucDoKhan: item.mucDoKhan,
            createdAt: item.createdAt,
          }));
          setActiveSosAlerts(
            mappedAlerts.filter(
              (item) =>
                !item.emergencyId || !dismissedBannerIds.has(item.emergencyId.toLowerCase()),
            ),
          );
          const sosNotifs = mappedAlerts
            .map((alert) => {
              const notif = toSosNotification(alert);
              return { ...notif, read: readIds.has(notif.dispatchId.toLowerCase()) };
            })
            .filter((item) => !clearedIds.has(item.dispatchId.toLowerCase()));
          setIncomingDeliveries((current) => {
            const nonSos = current
              .filter(
                (item) => item.kind !== 'sos' && !clearedIds.has(item.dispatchId.toLowerCase()),
              )
              .map((item) =>
                readIds.has(item.dispatchId.toLowerCase()) ? { ...item, read: true } : item,
              );
            return sortNotificationsUnreadFirst([...sosNotifs, ...nonSos]).slice(0, 12);
          });
        })
        .catch(() => {
          // ignore transient fetch failure
        });
    };

    if (isRedCrossOrAdmin) {
      loadPendingSosAlerts();

      const emergencySocket = createNamespaceSocket('/emergency');
      socketsToClose.push(emergencySocket);

      emergencySocket.on('connect', () => {
        loadPendingSosAlerts();
      });

      emergencySocket.on('emergency:red_alert', (payload: RedAlertPayload) => {
        const sosNotif = toSosNotification(payload);
        const alreadyCleared = getClearedNotificationIds(user.userId).has(
          sosNotif.dispatchId.toLowerCase(),
        );
        if (alreadyCleared) return;
        const alreadyRead = isNotificationRead(user.userId, sosNotif.dispatchId);
        if (!alreadyRead) {
          setSosBannerDismissed(false);
          setActiveSosAlerts((current) => {
            const exists = payload.emergencyId
              ? current.some(
                  (item) =>
                    item.emergencyId?.toLowerCase() === payload.emergencyId?.toLowerCase(),
                )
              : false;
            if (exists) return current;
            return [payload, ...current].slice(0, 6);
          });
          playSosAlertChime();
        }
        setIncomingDeliveries((current) => {
          if (
            current.some(
              (item) => item.dispatchId.toLowerCase() === sosNotif.dispatchId.toLowerCase(),
            )
          ) {
            return current;
          }
          return sortNotificationsUnreadFirst([
            { ...sosNotif, read: alreadyRead },
            ...current,
          ]).slice(0, 12);
        });
      });

      emergencySocket.on(
        'emergency:updated',
        (payload: { emergencyId?: string; trangThaiXuLy?: string }) => {
          if (!payload?.emergencyId) return;
          const targetId = payload.emergencyId.toLowerCase();
          if (payload.trangThaiXuLy && payload.trangThaiXuLy !== 'PENDING') {
            markNotificationIdsRead(user.userId, [`sos-${targetId}`]);
            setActiveSosAlerts((current) =>
              current.filter((item) => item.emergencyId?.toLowerCase() !== targetId),
            );
            setIncomingDeliveries((current) =>
              sortNotificationsUnreadFirst(
                current.map((item) =>
                  item.emergencyId?.toLowerCase() === targetId ? { ...item, read: true } : item,
                ),
              ),
            );
          }
        },
      );

      if (user.vaiTro === 'RED_CROSS_STAFF') {
        const staffSocket = createNamespaceSocket('/staff');
        socketsToClose.push(staffSocket);

        staffSocket.on(
          'donor:checkin_submitted',
          (payload: { checkInId: string; hoTen: string; stt: number; thoiGianCheckIn?: string }) => {
            const notifId = `reg-${payload.checkInId.toLowerCase()}`;
            if (getClearedNotificationIds(user.userId).has(notifId)) return;
            const alreadyRead = isNotificationRead(user.userId, notifId);
            setIncomingDeliveries((current) => {
              if (current.some((item) => item.dispatchId.toLowerCase() === notifId)) {
                return current;
              }
              const regNotif: IncomingDeliveryNotification = {
                dispatchId: notifId,
                kind: 'registration',
                destinationHospitalId: '',
                destinationHospitalName: `Đơn đăng ký mới: ${payload.hoTen} (STT #${payload.stt})`,
                tenBenhVienXuat: 'Đăng ký hiến máu',
                tenBenhVien: payload.hoTen,
                bloodType: '',
                rhFactor: '',
                units: 1,
                bienSoXe: 'Chờ duyệt lịch',
                taiXeHotline: 'Duyệt đăng ký',
                totalBags: 1,
                totalVolumeMl: 0,
                thoiGianXuatKho: payload.thoiGianCheckIn ?? new Date().toISOString(),
                read: alreadyRead,
              };
              return sortNotificationsUnreadFirst([regNotif, ...current]).slice(0, 12);
            });
          },
        );

        void apiRequest<
          { id: string; hoTen: string; stt: number; thoiGianCheckIn: string; trangThaiDuyet: string }[]
        >('/api/v1/events/approvals', { query: { trangThaiDuyet: 'CHO_DUYET' } })
          .then(({ data }) => {
            const readIds = getReadNotificationIds(user.userId);
            const clearedIds = getClearedNotificationIds(user.userId);
            const pendingRegs: IncomingDeliveryNotification[] = data
              .filter((reg) => reg.trangThaiDuyet === 'CHO_DUYET')
              .slice(0, 5)
              .filter((reg) => !clearedIds.has(`reg-${reg.id.toLowerCase()}`))
              .map((reg) => ({
                dispatchId: `reg-${reg.id.toLowerCase()}`,
                kind: 'registration',
                destinationHospitalId: '',
                destinationHospitalName: `Đơn chờ duyệt: ${reg.hoTen} (STT #${reg.stt})`,
                tenBenhVienXuat: 'Đăng ký hiến máu',
                tenBenhVien: reg.hoTen,
                bloodType: '',
                rhFactor: '',
                units: 1,
                bienSoXe: 'Chờ duyệt lịch',
                taiXeHotline: 'Duyệt đăng ký',
                totalBags: 1,
                totalVolumeMl: 0,
                thoiGianXuatKho: reg.thoiGianCheckIn,
                read: readIds.has(`reg-${reg.id.toLowerCase()}`),
              }));

            if (pendingRegs.length > 0) {
              setIncomingDeliveries((current) => {
                const existingIds = new Set(current.map((item) => item.dispatchId.toLowerCase()));
                const fresh = pendingRegs.filter(
                  (item) => !existingIds.has(item.dispatchId.toLowerCase()),
                );
                return sortNotificationsUnreadFirst([...current, ...fresh]).slice(0, 12);
              });
            }
          })
          .catch(() => {
            // ignore if endpoint unavailable
          });
      }
    }

    const hospSocket = createNamespaceSocket('/hospital');
    socketsToClose.push(hospSocket);
    hospSocket.on('hospital:dispatch_created', (payload: IncomingDeliveryPayload) => {
      const isHospitalMatch =
        user.vaiTro === 'HOSPITAL_STAFF' &&
        user.hospitalId?.toLowerCase() === payload.destinationHospitalId?.toLowerCase();

      if (isHospitalMatch || isRedCrossOrAdmin) {
        if (getClearedNotificationIds(user.userId).has(payload.dispatchId.toLowerCase())) return;
        const alreadyRead = isNotificationRead(user.userId, payload.dispatchId);
        setIncomingDeliveries((current) => {
          if (
            current.some(
              (delivery) => delivery.dispatchId.toLowerCase() === payload.dispatchId.toLowerCase(),
            )
          ) {
            return current;
          }
          const nextItem: IncomingDeliveryNotification = {
            ...payload,
            kind: 'dispatch',
            read: alreadyRead,
          };
          return sortNotificationsUnreadFirst([nextItem, ...current]).slice(0, 12);
        });
      }
    });

    hospSocket.on('emergency:updated', (payload: EmergencyUpdatedSocketPayload) => {
      if (
        user.vaiTro !== 'HOSPITAL_STAFF' ||
        !payload?.emergencyId ||
        !payload.phanHoiKhoMau ||
        !payload.hospitalId ||
        payload.hospitalId.toLowerCase() !== user.hospitalId?.toLowerCase()
      ) {
        return;
      }

      const notif = toSosResponseNotification({
        ...payload,
        emergencyId: payload.emergencyId,
        phanHoiKhoMau: payload.phanHoiKhoMau,
      });
      if (getClearedNotificationIds(user.userId).has(notif.dispatchId.toLowerCase())) return;
      const alreadyRead = isNotificationRead(user.userId, notif.dispatchId);
      setIncomingDeliveries((current) => {
        const filtered = current.filter(
          (item) =>
            !(
              item.kind === 'sos_response' &&
              item.emergencyId?.toLowerCase() === payload.emergencyId?.toLowerCase()
            ),
        );
        return sortNotificationsUnreadFirst([{ ...notif, read: alreadyRead }, ...filtered]).slice(
          0,
          12,
        );
      });
      if (!alreadyRead) {
        setHospitalSosBanner({
          notificationId: notif.dispatchId,
          emergencyId: payload.emergencyId,
          maBenhAn: payload.maBenhAn ?? '',
          nhomMauCan: payload.nhomMauCan ?? '',
          rhFactor: payload.rhFactor ?? '',
          soLuongTui: payload.soLuongTui ?? 1,
          phanHoiKhoMau: payload.phanHoiKhoMau,
          ghiChuPhanHoi: payload.ghiChuPhanHoi ?? null,
          nguoiPhanHoiEmail: payload.nguoiPhanHoiEmail ?? null,
        });
        playSosAlertChime();
      }
    });

    if (user.vaiTro === 'HOSPITAL_STAFF' && user.hospitalId) {
      void apiRequest<EmergencyRequestRecord[]>('/api/v1/hospital/emergency-requests')
        .then(({ data }) => {
          const readIds = getReadNotificationIds(user.userId);
          const clearedIds = getClearedNotificationIds(user.userId);
          const responded = (data ?? [])
            .filter(
              (item) =>
                item.hospitalId?.toLowerCase() === user.hospitalId?.toLowerCase() &&
                (item.phanHoiKhoMau === 'CON_MAU' || item.phanHoiKhoMau === 'HET_MAU') &&
                item.trangThaiXuLy === 'ACKNOWLEDGED',
            )
            .slice(0, 5)
            .map((item) => {
              const notif = toSosResponseNotification({
                emergencyId: item.id,
                hospitalId: item.hospitalId,
                tenBenhVien: item.tenBenhVien,
                maBenhAn: item.maBenhAn,
                nhomMauCan: item.nhomMauCan,
                rhFactor: item.rhFactor,
                soLuongTui: item.soLuongTui,
                mucDoKhan: item.mucDoKhan,
                phanHoiKhoMau: item.phanHoiKhoMau!,
                ghiChuPhanHoi: item.ghiChuPhanHoi,
                thoiGianPhanHoi: item.thoiGianPhanHoi,
                nguoiPhanHoiEmail: item.nguoiPhanHoiEmail,
              });
              return { ...notif, read: readIds.has(notif.dispatchId.toLowerCase()) };
            })
            .filter((notif) => !clearedIds.has(notif.dispatchId.toLowerCase()));
          if (responded.length > 0) {
            setIncomingDeliveries((current) => {
              const existingIds = new Set(current.map((item) => item.dispatchId.toLowerCase()));
              const fresh = responded.filter(
                (item) => !existingIds.has(item.dispatchId.toLowerCase()),
              );
              return sortNotificationsUnreadFirst([...fresh, ...current]).slice(0, 12);
            });
          }
        })
        .catch(() => {
          // ignore transient fetch failure
        });
    }

    if ((user.vaiTro === 'HOSPITAL_STAFF' && user.hospitalId) || user.vaiTro === 'RED_CROSS_STAFF') {
      void apiRequest<DispatchItem[]>('/api/v1/hospital/dispatches', {
        query: { limit: 'all' },
      })
        .then(({ data }) => {
          const readIds = getReadNotificationIds(user.userId);
          const clearedIds = getClearedNotificationIds(user.userId);
          const pending = data
            .filter(
              (dispatch) =>
                (user.vaiTro === 'RED_CROSS_STAFF' ||
                  dispatch.hospitalId?.toLowerCase() === user.hospitalId?.toLowerCase()) &&
                (dispatch.trangThaiGiao === 'IN_TRANSIT' ||
                  dispatch.trangThaiGiao === 'PARTIAL_RECEIVED') &&
                dispatch.soTuiMau > (dispatch.soTuiDaNhan ?? 0),
            )
            .slice(0, 12)
            .filter((dispatch) => !clearedIds.has(dispatch.id.toLowerCase()))
            .map((dispatch) => ({
              ...toIncomingDeliveryNotification(dispatch),
              read: readIds.has(dispatch.id.toLowerCase()),
            }));
          const pendingIds = new Set(pending.map((dispatch) => dispatch.dispatchId.toLowerCase()));

          setIncomingDeliveryError(null);
          setIncomingDeliveries((current) => {
            const currentEventsNotInResponse = current
              .filter(
                (dispatch) =>
                  !pendingIds.has(dispatch.dispatchId.toLowerCase()) &&
                  !clearedIds.has(dispatch.dispatchId.toLowerCase()),
              )
              .map((dispatch) =>
                readIds.has(dispatch.dispatchId.toLowerCase())
                  ? { ...dispatch, read: true }
                  : dispatch,
              );
            return sortNotificationsUnreadFirst([...currentEventsNotInResponse, ...pending]).slice(
              0,
              12,
            );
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
      for (const s of socketsToClose) {
        s.disconnect();
      }
    };
  }, [user]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleQuickBannerSosRespond = async (
    emergencyId: string,
    stockStatus: 'CON_MAU' | 'HET_MAU',
  ) => {
    setRespondingBannerSosId(emergencyId);
    try {
      await apiRequest(`/api/v1/hospital/emergency/${emergencyId}/respond`, {
        method: 'POST',
        body: { stockStatus },
      });
      const targetId = emergencyId.toLowerCase();
      setActiveSosAlerts((current) =>
        current.filter((item) => item.emergencyId?.toLowerCase() !== targetId),
      );
      markNotificationsRead([`sos-${targetId}`]);
    } catch {
      navigate('/app/hospital#hospital-sos-list');
    } finally {
      setRespondingBannerSosId(null);
    }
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
            <div className="text-xs font-bold text-slate-900 truncate">
              {formatAccountDisplay(user.email)}
            </div>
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
        {showSosHeaderBanner && latestRedAlert && (
          <header
            role="alert"
            aria-live="assertive"
            className="sticky top-0 z-40 bg-gradient-to-r from-red-800 via-red-700 to-rose-700 text-white px-3 sm:px-4 py-2 flex items-center gap-3 shadow-md border-b border-red-900/40"
          >
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/30 px-2.5 py-1 text-xs font-extrabold tracking-wide shrink-0">
              <ShieldAlert className="h-4 w-4 text-amber-300 animate-pulse shrink-0" />
              <span>BÁO ĐỘNG ĐỎ SOS</span>
              {activeSosAlerts.length > 1 && (
                <span className="rounded-full bg-amber-300 text-red-900 px-1.5 py-0.2 text-[10px] font-black">
                  {activeSosAlerts.length}
                </span>
              )}
            </div>

            <div className="sos-marquee-container flex-1 min-w-0 text-sm font-bold">
              <div
                className="sos-marquee-track"
                style={
                  {
                    '--sos-marquee-duration': `${Math.max(44, Math.round(sosMarqueeText.length * 0.3))}s`,
                  } as CSSProperties
                }
              >
                <span className="pr-16">{sosMarqueeText}</span>
                <span className="pr-16" aria-hidden="true">
                  {sosMarqueeText}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {latestRedAlert.emergencyId && (
                <>
                  <button
                    type="button"
                    disabled={respondingBannerSosId === latestRedAlert.emergencyId}
                    onClick={() =>
                      void handleQuickBannerSosRespond(latestRedAlert.emergencyId!, 'CON_MAU')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-500 shadow-xs whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Còn máu
                  </button>
                  <button
                    type="button"
                    disabled={respondingBannerSosId === latestRedAlert.emergencyId}
                    onClick={() =>
                      void handleQuickBannerSosRespond(latestRedAlert.emergencyId!, 'HET_MAU')
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-extrabold text-red-950 hover:bg-amber-300 shadow-xs whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Hết máu
                  </button>
                </>
              )}
              <Link
                to={redAlertDispatchPath}
                onClick={() => {
                  const targetId = latestRedAlert.emergencyId?.toLowerCase();
                  if (targetId) {
                    markNotificationsRead([`sos-${targetId}`]);
                  }
                }}
                className="rounded-lg bg-white px-3 py-1.5 text-xs font-extrabold text-red-800 hover:bg-red-50 shadow-xs whitespace-nowrap"
              >
                Điều phối FEFO
              </Link>
              <button
                type="button"
                onClick={() => {
                  const idsToDismiss = activeSosAlerts
                    .map((item) => item.emergencyId)
                    .filter((id): id is string => Boolean(id));
                  dismissSosBannerIds(user?.userId, idsToDismiss);
                  setActiveSosAlerts([]);
                  setSosBannerDismissed(true);
                }}
                className="text-xs text-red-100 hover:text-white underline cursor-pointer"
              >
                Ẩn
              </button>
            </div>
          </header>
        )}

        {showHospitalResponseBanner && hospitalSosBanner && (
          <header
            role="alert"
            aria-live="assertive"
            className={`sticky top-0 z-40 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-white shadow-md border-b ${
              hospitalSosBanner.phanHoiKhoMau === 'CON_MAU'
                ? 'bg-emerald-700 border-emerald-900/30'
                : 'bg-rose-700 border-rose-900/40'
            }`}
          >
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold min-w-0">
              {hospitalSosBanner.phanHoiKhoMau === 'CON_MAU' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0 text-amber-200" />
              )}
              <span className="truncate">
                Hội Chữ thập đỏ phản hồi tin SOS:{' '}
                <strong>
                  {hospitalSosBanner.phanHoiKhoMau === 'CON_MAU' ? 'CÒN MÁU' : 'HẾT MÁU'}
                </strong>
                {hospitalSosBanner.nhomMauCan
                  ? ` (${hospitalSosBanner.soLuongTui} túi ${hospitalSosBanner.nhomMauCan}${hospitalSosBanner.rhFactor})`
                  : ''}
                {hospitalSosBanner.maBenhAn ? ` · Mã BA: ${hospitalSosBanner.maBenhAn}` : ''}
                {hospitalSosBanner.ghiChuPhanHoi ? ` — ${hospitalSosBanner.ghiChuPhanHoi}` : ''}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/app/hospital#hospital-sos-list"
                onClick={() => {
                  markNotificationsRead([hospitalSosBanner.notificationId]);
                  setHospitalSosBanner(null);
                }}
                className="rounded-lg bg-white px-3 py-1 text-xs font-extrabold text-slate-900 hover:bg-slate-100 whitespace-nowrap"
              >
                Xem tin SOS
              </Link>
              <button
                type="button"
                onClick={() => {
                  markNotificationsRead([hospitalSosBanner.notificationId]);
                  setHospitalSosBanner(null);
                }}
                className="text-xs text-white/85 hover:text-white underline cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </header>
        )}

        {(user?.vaiTro === 'HOSPITAL_STAFF' ||
          user?.vaiTro === 'RED_CROSS_STAFF' ||
          user?.vaiTro === 'ADMIN') && (
          <div
            className={`fixed right-3 z-50 flex items-center gap-2 md:right-5 ${
              hasTopStickyBanner ? 'top-14' : 'top-3'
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
                      {user?.vaiTro === 'HOSPITAL_STAFF'
                        ? 'Điều phối & Phản hồi SOS'
                        : 'Thông báo SOS & Hệ thống'}
                    </h2>
                    <div className="flex items-center gap-2">
                      {incomingDeliveries.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            clearNotificationsFromBell(
                              incomingDeliveries.map((item) => item.dispatchId),
                            )
                          }
                          className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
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
                        Chưa có thông báo mới.
                      </p>
                    ) : (
                      [...incomingDeliveries]
                        .sort((a, b) => {
                          if (a.read !== b.read) return a.read ? 1 : -1;
                          const getTime = (item: typeof a) => {
                            const raw = (item as { receivedAt?: string; createdAt?: string; thoiGianTao?: string; thoiGianXuat?: string });
                            return new Date(raw.receivedAt ?? raw.createdAt ?? raw.thoiGianTao ?? raw.thoiGianXuat ?? 0).getTime();
                          };
                          return getTime(b) - getTime(a);
                        })
                        .map((delivery) => {
                        const isSosResponse =
                          delivery.kind === 'sos_response' ||
                          delivery.dispatchId.startsWith('sos-resp-');
                        const isSos =
                          !isSosResponse &&
                          (delivery.kind === 'sos' || delivery.dispatchId.startsWith('sos-'));
                        const isReg =
                          delivery.kind === 'registration' || delivery.dispatchId.startsWith('reg-');
                        return (
                          <article
                            key={delivery.dispatchId}
                            className={`rounded-lg border p-3 transition ${
                              delivery.read
                                ? 'border-slate-200 bg-slate-50 opacity-50 grayscale-[35%] hover:opacity-85 hover:grayscale-0'
                                : isSosResponse
                                  ? delivery.phanHoiKhoMau === 'CON_MAU'
                                    ? 'border-emerald-300 bg-emerald-50'
                                    : 'border-rose-300 bg-rose-50'
                                  : isSos
                                    ? 'border-red-300 bg-red-50'
                                    : 'border-amber-200 bg-amber-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => markNotificationsRead([delivery.dispatchId])}
                              aria-pressed={delivery.read}
                              className="block w-full text-left cursor-pointer"
                            >
                              <span
                                className={`flex items-center gap-1.5 text-xs font-bold ${
                                  isSosResponse
                                    ? delivery.phanHoiKhoMau === 'CON_MAU'
                                      ? 'text-emerald-800'
                                      : 'text-rose-800'
                                    : isSos
                                      ? 'text-red-800'
                                      : 'text-slate-900'
                                }`}
                              >
                                {isSosResponse ? (
                                  delivery.phanHoiKhoMau === 'CON_MAU' ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                  ) : (
                                    <XCircle className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                                  )
                                ) : (
                                  isSos && <ShieldAlert className="h-3.5 w-3.5 text-red-600 shrink-0" />
                                )}
                                {isSosResponse
                                  ? delivery.phanHoiKhoMau === 'CON_MAU'
                                    ? 'Hội CTĐ phản hồi SOS: CÒN MÁU'
                                    : 'Hội CTĐ phản hồi SOS: HẾT MÁU'
                                  : isSos
                                    ? `🚨 Lệnh SOS (${delivery.bienSoXe}) — ${delivery.tenBenhVien}`
                                    : isReg
                                      ? 'Đơn đăng ký hiến máu mới'
                                      : `Chuyến hàng đến ${delivery.tenBenhVien}`}
                              </span>
                              <span className="mt-1 block text-xs leading-relaxed text-slate-700">
                                {isSosResponse ? (
                                  <>
                                    Yêu cầu <strong>{delivery.units} túi</strong> nhóm{' '}
                                    <strong className="text-rose-700">
                                      {delivery.bloodType}
                                      {delivery.rhFactor}
                                    </strong>
                                    {delivery.maBenhAn ? ` · Mã BA: ${delivery.maBenhAn}` : ''}
                                    {delivery.ghiChuPhanHoi ? (
                                      <>
                                        <br />
                                        Ghi chú: <strong>{delivery.ghiChuPhanHoi}</strong>
                                      </>
                                    ) : null}
                                  </>
                                ) : isSos ? (
                                  <>
                                    Cần gấp <strong>{delivery.units} túi</strong> nhóm{' '}
                                    <strong className="text-red-700">
                                      {delivery.bloodType}
                                      {delivery.rhFactor}
                                    </strong>
                                    {delivery.maBenhAn ? ` · Mã BA: ${delivery.maBenhAn}` : ''}
                                  </>
                                ) : isReg ? (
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
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  markNotificationsRead([delivery.dispatchId]);
                                  setIsIncomingDeliveriesOpen(false);
                                  navigate(
                                    isSosResponse
                                      ? '/app/hospital#hospital-sos-list'
                                      : isSos
                                        ? (delivery.actionPath || '/app/hospital')
                                        : isReg
                                          ? '/app/approvals'
                                          : '/app/hospital#dispatch-history-section',
                                  );
                                }}
                                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer ${
                                  isSosResponse
                                    ? delivery.phanHoiKhoMau === 'CON_MAU'
                                      ? 'bg-emerald-600 hover:bg-emerald-700'
                                      : 'bg-rose-600 hover:bg-rose-700'
                                    : isSos
                                      ? 'bg-red-700 hover:bg-red-800'
                                      : 'bg-rose-600 hover:bg-rose-700'
                                }`}
                              >
                                {isSosResponse ? (
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                ) : isSos ? (
                                  <ShieldAlert className="h-3.5 w-3.5" />
                                ) : (
                                  <PackageCheck className="h-3.5 w-3.5" />
                                )}
                                {isSosResponse
                                  ? 'Xem phản hồi SOS'
                                  : isSos
                                    ? 'Điều phối FEFO'
                                    : isReg
                                      ? 'Mở Duyệt lịch đăng ký'
                                      : 'Mở lịch sử tiếp nhận'}
                              </button>
                              {!isSosResponse && isSos && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    markNotificationsRead([delivery.dispatchId]);
                                    setIsIncomingDeliveriesOpen(false);
                                    navigate('/app/hospital#hospital-sos-list');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  Báo Còn/Hết máu
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              )}
              <button
                type="button"
                aria-label={`Thông báo${unreadIncomingCount ? `, ${unreadIncomingCount} chưa đọc` : ''}`}
                aria-expanded={isIncomingDeliveriesOpen}
                onClick={() => setIsIncomingDeliveriesOpen((open) => !open)}
                className={`relative flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md transition focus:outline-none focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 ${
                  unreadSosCount > 0
                    ? 'bg-red-700 shadow-red-300 hover:bg-red-800'
                    : 'bg-rose-600 shadow-rose-200 hover:bg-rose-700'
                }`}
              >
                {unreadSosCount > 0 && (
                  <span className="absolute inset-0 rounded-full bg-red-500 opacity-50 animate-ping pointer-events-none" />
                )}
                <Bell
                  className={`relative h-5 w-5 ${
                    unreadSosCount > 0
                      ? 'animate-bell-ring'
                      : unreadIncomingCount > 0
                        ? 'animate-pulse'
                        : ''
                  }`}
                />
                {unreadIncomingCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 text-red-950 border border-white px-1 text-[10px] font-black shadow-xs">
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
