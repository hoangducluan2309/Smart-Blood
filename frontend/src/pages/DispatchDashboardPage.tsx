import {
  Ambulance,
  ArrowRight,
  CalendarDays,
  Droplets,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card } from '../components/ui';
import { useCoalescedCallback } from '../hooks/useCoalescedCallback';
import { ApiClientError, apiRequest } from '../lib/api';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2BloodBags,
  filterTv2Dispatches,
  filterTv2Events,
  filterTv2Queue,
  isTv2MainEventId,
  normalizeTv2Emergencies,
  summarizeTv2Inventory,
} from '../lib/tv2DataScope';
import type {
  BloodType,
  DispatchItem,
  DonationEvent,
  EmergencyRequestItem,
  EmergencyRequestRecord,
  FefoBloodBag,
  InventorySummaryItem,
  MedicalQueueItem,
  RhFactor,
} from '../types/api';

const ALL_8_GROUPS: Array<{ nhomMau: BloodType; rhFactor: RhFactor }> = [
  { nhomMau: 'O', rhFactor: '+' },
  { nhomMau: 'O', rhFactor: '-' },
  { nhomMau: 'A', rhFactor: '+' },
  { nhomMau: 'A', rhFactor: '-' },
  { nhomMau: 'B', rhFactor: '+' },
  { nhomMau: 'B', rhFactor: '-' },
  { nhomMau: 'AB', rhFactor: '+' },
  { nhomMau: 'AB', rhFactor: '-' },
];

const KPI_TONES: Record<'rose' | 'amber' | 'blue' | 'emerald', string> = {
  rose: 'bg-rose-50 text-rose-700',
  amber: 'bg-amber-50 text-amber-700',
  blue: 'bg-sky-50 text-sky-700',
  emerald: 'bg-emerald-50 text-emerald-700',
};

function MetricCard({
  title,
  value,
  detail,
  icon: Icon,
  tone,
  href,
}: {
  title: string;
  value: string;
  detail: string;
  icon: LucideIcon;
  tone: 'rose' | 'amber' | 'blue' | 'emerald';
  href: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
        </div>
        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${KPI_TONES[tone]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="truncate text-xs text-slate-500">{detail}</p>
        <Link
          to={href}
          aria-label={`Xem ${title.toLowerCase()}`}
          className="shrink-0 text-xs font-semibold text-rose-700 hover:underline"
        >
          Chi tiết <ArrowRight className="ml-0.5 inline h-3 w-3" />
        </Link>
      </div>
    </Card>
  );
}

export function DispatchDashboardPage() {
  const [inventory, setInventory] = useState<InventorySummaryItem[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyRequestItem[]>([]);
  const [dispatches, setDispatches] = useState<DispatchItem[]>([]);
  const [events, setEvents] = useState<DonationEvent[]>([]);
  const [activeQueue, setActiveQueue] = useState<MedicalQueueItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [queueRefreshToken, setQueueRefreshToken] = useState(0);
  const [queueLoading, setQueueLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAllMetrics = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setQueueRefreshToken((current) => current + 1);

    try {
      const [inventoryRes, emergencyRes, dispatchRes, eventRes] = await Promise.all([
        apiRequest<FefoBloodBag[]>('/api/v1/inventory/fefo-list', {
          query: { limit: 'all' },
        }),
        apiRequest<EmergencyRequestRecord[]>('/api/v1/hospital/emergency-requests'),
        apiRequest<DispatchItem[]>('/api/v1/hospital/dispatches', {
          query: { limit: 'all' },
        }),
        apiRequest<DonationEvent[]>('/api/v1/events', {
          query: { limit: 'all', trangThai: 'ACTIVE' },
        }),
      ]);

      setInventory(summarizeTv2Inventory(filterTv2BloodBags(inventoryRes.data)));
      setEmergencies(normalizeTv2Emergencies(emergencyRes.data));
      setDispatches(filterTv2Dispatches(dispatchRes.data));

      const activeEvents = filterTv2Events(eventRes.data);
      setEvents(activeEvents);
      const defaultEvent =
        activeEvents.find((event) => isTv2MainEventId(event.id)) ?? activeEvents[0];
      setSelectedEventId((current) =>
        activeEvents.some((event) => event.id === current) ? current : defaultEvent?.id ?? '',
      );
      setLastUpdated(new Date().toLocaleTimeString('vi-VN'));
    } catch (error) {
      setLoadError(
        error instanceof ApiClientError
          ? error.message
          : 'Không thể tải dữ liệu tổng quan. Vui lòng kiểm tra kết nối và thử lại.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllMetrics();
  }, [loadAllMetrics]);

  useEffect(() => {
    if (!selectedEventId) {
      setActiveQueue([]);
      setQueueLoading(false);
      return;
    }

    let cancelled = false;
    setActiveQueue([]);
    setQueueLoading(true);
    void apiRequest<MedicalQueueItem[]>(`/api/v1/medical/queue/${selectedEventId}`, {
      query: { limit: 'all' },
    })
      .then((response) => {
        if (!cancelled) {
          setActiveQueue(filterTv2Queue(response.data, selectedEventId));
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(
            error instanceof ApiClientError
              ? error.message
              : 'Không thể tải hàng chờ của sự kiện đã chọn.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setQueueLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedEventId, queueRefreshToken]);

  const coalescedRefresh = useCoalescedCallback(loadAllMetrics, 150);

  useEffect(() => {
    const inventorySocket = createNamespaceSocket('/inventory');
    const emergencySocket = createNamespaceSocket('/emergency');
    const hospitalSocket = createNamespaceSocket('/hospital');

    inventorySocket.on('inventory:stock_changed', coalescedRefresh);
    emergencySocket.on('emergency:red_alert', coalescedRefresh);
    emergencySocket.on('emergency:updated', coalescedRefresh);
    hospitalSocket.on('hospital:bag_received', coalescedRefresh);

    return () => {
      inventorySocket.disconnect();
      emergencySocket.disconnect();
      hospitalSocket.disconnect();
    };
  }, [coalescedRefresh]);

  const totalInStock = useMemo(
    () => inventory.reduce((sum, item) => sum + (item.soTuiTrongKho ?? item.soLuongTui ?? 0), 0),
    [inventory],
  );
  const totalVolume = useMemo(
    () => inventory.reduce((sum, item) => sum + item.tongTheTichMl, 0),
    [inventory],
  );
  const expiringSoon = useMemo(
    () => inventory.reduce((sum, item) => sum + (item.sapHetHan7Ngay ?? 0), 0),
    [inventory],
  );
  const pendingEmergencies = useMemo(
    () => emergencies.filter((item) => item.trangThai === 'PENDING'),
    [emergencies],
  );
  const inTransitDispatches = useMemo(
    () => dispatches.filter((item) => item.trangThaiGiao === 'IN_TRANSIT'),
    [dispatches],
  );
  const activeEvent = useMemo(
    () => events.find((event) => event.id === selectedEventId),
    [events, selectedEventId],
  );
  const matrixData = useMemo(
    () =>
      ALL_8_GROUPS.map((group) => {
        const summary = inventory.find(
          (item) => item.nhomMau === group.nhomMau && item.rhFactor === group.rhFactor,
        );
        return {
          ...group,
          count: summary?.soTuiTrongKho ?? summary?.soLuongTui ?? 0,
          volume: summary?.tongTheTichMl ?? 0,
          expiring: summary?.sapHetHan7Ngay ?? 0,
        };
      }),
    [inventory],
  );
  const waitingForExam = useMemo(
    () => activeQueue.filter((item) => item.buocHienTai === 'CHO_KHAM'),
    [activeQueue],
  );
  const waitingForTest = useMemo(
    () => activeQueue.filter((item) => item.buocHienTai === 'CHO_XET_NGHIEM'),
    [activeQueue],
  );
  const waitingForDonation = useMemo(
    () => activeQueue.filter((item) => item.buocHienTai === 'CHO_LAY_MAU'),
    [activeQueue],
  );
  const completedDonations = activeQueue.filter((item) => item.buocHienTai === 'HOAN_THANH');
  const latestEmergencies = [...emergencies]
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 4);
  const showPlaceholder = !lastUpdated;
  const formatCount = (value: number) =>
    showPlaceholder ? '—' : value.toLocaleString('vi-VN');

  const metrics = [
    {
      title: 'Tồn kho khả dụng',
      value: `${formatCount(totalInStock)} túi`,
      detail: `${formatCount(totalVolume)} ml · ${formatCount(expiringSoon)} túi sắp hết hạn`,
      icon: Droplets,
      tone: 'rose' as const,
      href: '/app/inventory',
    },
    {
      title: 'Cấp cứu đang chờ',
      value: formatCount(pendingEmergencies.length),
      detail: `${formatCount(emergencies.length)} yêu cầu tất cả`,
      icon: ShieldAlert,
      tone: 'amber' as const,
      href: '/app/hospital',
    },
    {
      title: 'Sự kiện đang tiếp nhận',
      value: formatCount(events.length),
      detail: `${queueLoading ? 'Đang tải hàng chờ' : formatCount(activeQueue.length)} lượt đang xử lý`,
      icon: CalendarDays,
      tone: 'emerald' as const,
      href: '/app/medical',
    },
    {
      title: 'Vận chuyển',
      value: `${formatCount(inTransitDispatches.length)} chuyến`,
      detail: `${formatCount(dispatches.length)} lượt xuất kho`,
      icon: Truck,
      tone: 'blue' as const,
      href: '/app/hospital',
    },
  ];

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">
            Điều phối chiến dịch
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Bảng điều hành SmartBlood
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tình hình kho máu, tiếp nhận hiến máu và cấp cứu
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">
            Cập nhật {lastUpdated || (loading ? 'đang tải' : 'chưa có dữ liệu')}
          </span>
          <button
            type="button"
            onClick={() => void loadAllMetrics()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
        </div>
      </header>

      {loadError && (
        <Alert
          title="Không thể cập nhật đầy đủ dữ liệu"
          message={`${loadError} Vui lòng thử làm mới.`}
        />
      )}

      <section aria-label="Chỉ số chính" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <MetricCard key={metric.title} {...metric} />
        ))}
      </section>

      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Tồn kho theo nhóm máu</h2>
            <p className="mt-1 text-xs text-slate-500">
              Dưới 5 túi cần bổ sung · 5–15 túi cần theo dõi · trên 15 túi đủ dùng
            </p>
          </div>
          <Link
            to="/app/inventory"
            className="text-sm font-medium text-rose-700 hover:underline"
          >
            Mở kho máu <ArrowRight className="ml-1 inline h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
          {matrixData.map((group) => {
            const isLow = !showPlaceholder && group.count < 5;
            const isMedium = group.count >= 5 && group.count <= 15;
            return (
              <div
                key={`${group.nhomMau}${group.rhFactor}`}
                className={`rounded-lg border p-3 ${
                  isLow ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <BloodGroupPill group={group.nhomMau} rh={group.rhFactor} />
                  {isLow && <span className="text-[10px] font-medium text-rose-700">Thấp</span>}
                </div>
                <div className="mt-3 text-xl font-bold tabular-nums text-slate-900">
                  {formatCount(group.count)}
                  <span className="ml-1 text-xs font-normal text-slate-500">túi</span>
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {group.volume.toLocaleString('vi-VN')} ml
                </div>
                {group.expiring > 0 && (
                  <div className="mt-1 text-[10px] font-medium text-amber-700">
                    {group.expiring} sắp hết hạn
                  </div>
                )}
                {!isLow && !showPlaceholder && (
                  <div className="mt-1 text-[10px] text-slate-400">
                    {isMedium ? 'Theo dõi' : 'Đủ dùng'}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                <HeartPulse className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Tiếp nhận y tế</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {activeEvent?.tenSuKien ?? 'Chưa có sự kiện đang tiếp nhận'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor="dashboard-event-select">
                Chọn sự kiện
              </label>
              <select
                id="dashboard-event-select"
                value={selectedEventId}
                onChange={(event) => setSelectedEventId(event.target.value)}
                disabled={events.length === 0 || loading}
                className="max-w-56 rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700 disabled:bg-slate-50"
              >
                {events.length === 0 ? (
                  <option value="">Không có sự kiện</option>
                ) : (
                  events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.tenSuKien}
                    </option>
                  ))
                )}
              </select>
              <Link
                to="/app/medical"
                className="hidden text-sm font-medium text-rose-700 hover:underline sm:inline"
              >
                Bàn khám
              </Link>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
            <QueueColumn
              title="Chờ khám"
              items={waitingForExam}
              tone="sky"
              loading={queueLoading}
              renderDetail={(item) => `${item.luongMauDangKy} ml`}
            />
            <QueueColumn
              title="Chờ xét nghiệm"
              items={waitingForTest}
              tone="amber"
              loading={queueLoading}
              renderDetail={(item) => `${item.theTichDuocPhep ?? item.luongMauDangKy} ml`}
            />
            <QueueColumn
              title="Chờ lấy máu"
              items={waitingForDonation}
              tone="indigo"
              loading={queueLoading}
              renderDetail={(item) =>
                item.nhomMauSoBo ? `${item.nhomMauSoBo}${item.rhFactorSoBo ?? ''}` : 'Đã khám'
              }
            />
            <QueueColumn
              title="Đã thu nhận"
              items={completedDonations}
              tone="emerald"
              loading={queueLoading}
              renderDetail={() => 'Đã tạo mã túi máu'}
            />
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                <Ambulance className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Yêu cầu cấp cứu</h2>
                <p className="mt-0.5 text-xs text-slate-500">Các yêu cầu mới nhất</p>
              </div>
            </div>
            <Link
              to="/app/hospital"
              className="text-sm font-medium text-rose-700 hover:underline"
            >
              Tất cả
            </Link>
          </div>

          {latestEmergencies.length === 0 ? (
            <div className="rounded-lg bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">
              {showPlaceholder ? 'Đang tải yêu cầu...' : 'Chưa có yêu cầu cấp cứu.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {latestEmergencies.map((emergency) => (
                <div key={emergency.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {emergency.patientCaseId}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {emergency.phanHoiKhoMau === 'CON_MAU' && (
                        <Badge tone="emerald">Còn máu</Badge>
                      )}
                      {emergency.phanHoiKhoMau === 'HET_MAU' && (
                        <Badge tone="red">Hết máu</Badge>
                      )}
                      {!emergency.phanHoiKhoMau && emergency.thoiGianBaoLanhDao && (
                        <Badge tone="amber">Đã báo lãnh đạo</Badge>
                      )}
                      <Badge
                        tone={
                          emergency.trangThai === 'PENDING'
                            ? 'red'
                            : emergency.trangThai === 'DISPATCHED'
                              ? 'emerald'
                              : emergency.urgencyLevel === 'NGUY_CAP'
                                ? 'amber'
                                : 'slate'
                        }
                      >
                        {emergency.trangThai === 'PENDING'
                          ? 'Chờ xử lý'
                          : emergency.trangThai === 'DISPATCHED'
                            ? 'Đã xuất xe'
                            : emergency.trangThai === 'ACKNOWLEDGED'
                              ? 'Đã phản hồi'
                              : 'Đang xử lý'}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span>{emergency.tenBenhVien ?? 'Bệnh viện đối tác'}</span>
                    <div className="flex items-center gap-2">
                      <BloodGroupPill group={emergency.bloodType} rh={emergency.rhFactor} />
                      <span className="font-semibold text-slate-800">
                        {emergency.unitsNeeded} túi
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {new Date(emergency.createdAt).toLocaleString('vi-VN')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Truck className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">Theo dõi vận chuyển</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Các chuyến xuất kho gần đây
              </p>
            </div>
          </div>
          <Link
            to="/app/hospital"
            className="text-sm font-medium text-rose-700 hover:underline"
          >
            Mở điều phối
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 pr-4">Mã chuyến</th>
                <th className="py-2.5 pr-4">Túi máu</th>
                <th className="py-2.5 pr-4">Bệnh viện</th>
                <th className="py-2.5 pr-4">Xe / tài xế</th>
                <th className="py-2.5 pr-4">Thời gian</th>
                <th className="py-2.5">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {dispatches.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    {showPlaceholder ? 'Đang tải dữ liệu...' : 'Chưa có chuyến xuất kho.'}
                  </td>
                </tr>
              ) : (
                dispatches.slice(0, 5).map((dispatch) => (
                  <tr key={dispatch.id} className="text-slate-700">
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-900">
                      {dispatch.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="py-3 pr-4 tabular-nums">{dispatch.soTuiMau}</td>
                    <td className="py-3 pr-4">
                      {dispatch.tenBenhVien ?? 'Bệnh viện đối tác'}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-medium">{dispatch.bienSoXe}</span>
                      <span className="text-slate-500"> · {dispatch.taiXeHotline}</span>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-500">
                      {dispatch.thoiGianXuatKho
                        ? new Date(dispatch.thoiGianXuatKho).toLocaleString('vi-VN')
                        : '—'}
                    </td>
                    <td className="py-3">
                      <Badge
                        tone={dispatch.trangThaiGiao === 'IN_TRANSIT' ? 'amber' : 'emerald'}
                      >
                        {dispatch.trangThaiGiao === 'IN_TRANSIT'
                          ? 'Đang giao'
                          : dispatch.trangThaiGiao}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function QueueColumn({
  title,
  items,
  tone,
  loading,
  renderDetail,
}: {
  title: string;
  items: MedicalQueueItem[];
  tone: 'sky' | 'amber' | 'indigo' | 'emerald';
  loading: boolean;
  renderDetail: (item: MedicalQueueItem) => string;
}) {
  const toneClasses: Record<typeof tone, string> = {
    sky: 'border-sky-200 bg-sky-50/60 text-sky-800',
    amber: 'border-amber-200 bg-amber-50/60 text-amber-800',
    indigo: 'border-indigo-200 bg-indigo-50/60 text-indigo-800',
    emerald: 'border-emerald-200 bg-emerald-50/60 text-emerald-800',
  };

  return (
    <section className={`rounded-lg border p-3 ${toneClasses[tone]}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold">{title}</h3>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
          {items.length}
        </span>
      </div>
      <div className="max-h-52 space-y-2 overflow-y-auto">
        {items.length === 0 ? (
          <p className="py-5 text-center text-xs text-slate-500">
            {loading ? 'Đang tải...' : 'Không có người chờ'}
          </p>
        ) : (
          items.slice(0, 5).map((item) => (
            <div
              key={item.checkInId}
              className="rounded-md border border-white bg-white px-2.5 py-2 text-slate-800"
            >
              <p className="truncate text-xs font-semibold">
                #{String(item.stt).padStart(3, '0')} · {item.hoTen}
              </p>
              <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                <span>{renderDetail(item)}</span>
                <span>{item.thoiGianCheckIn?.slice(11, 16)}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
