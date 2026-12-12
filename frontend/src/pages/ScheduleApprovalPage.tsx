import {
  AlertCircle,
  Ban,
  CalendarCheck,
  CalendarDays,
  Clock,
  ExternalLink,
  Heart,
  MapPin,
  Phone,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card, PaginationControls } from '../components/ui';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { apiRequest, ApiClientError } from '../lib/api';
import { computeEffectiveEventStatus } from '../lib/formatters';
import { filterTv2Events, isTv2CheckIn, paginateItems } from '../lib/tv2DataScope';
import type { DonationEvent, DonorRegistrationItem, EventStatus, PaginationMeta } from '../types/api';

const APPROVAL_TONE: Record<'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI', 'amber' | 'emerald' | 'red'> = {
  CHO_DUYET: 'amber',
  DA_DUYET: 'emerald',
  TU_CHOI: 'red',
};

const APPROVAL_LABEL: Record<'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI', string> = {
  CHO_DUYET: 'Chờ duyệt lịch',
  DA_DUYET: 'Đã duyệt lịch',
  TU_CHOI: 'Đã từ chối',
};

export function ScheduleApprovalPage() {
  const [activeTab, setActiveTab] = useState<'DONOR_REGISTRATIONS' | 'CAMPAIGN_SCHEDULES'>('DONOR_REGISTRATIONS');

  // Registrations state
  const [registrations, setRegistrations] = useState<DonorRegistrationItem[]>([]);
  const [events, setEvents] = useState<DonationEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'CHO_DUYET' | 'DA_DUYET' | 'TU_CHOI'>('CHO_DUYET');
  const [statusCounts, setStatusCounts] = useState({
    ALL: 0,
    CHO_DUYET: 0,
    DA_DUYET: 0,
    TU_CHOI: 0,
  });
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 300);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [campaignPage, setCampaignPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Reject modal state
  const [rejectingItem, setRejectingItem] = useState<DonorRegistrationItem | null>(null);
  const [rejectReason, setRejectReason] = useState('Chưa đủ thời gian hồi phục 84 ngày');
  const [printingTicketItem, setPrintingTicketItem] = useState<DonorRegistrationItem | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchRegistrations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DonorRegistrationItem[]>('/api/v1/events/approvals', {
        query: {
          limit: 'all',
          eventId: selectedEventId || undefined,
          search: debouncedSearchTerm.trim() || undefined,
        },
      });
      const scopedRegistrations = res.data.filter(isTv2CheckIn);
      setStatusCounts({
        ALL: scopedRegistrations.length,
        CHO_DUYET: scopedRegistrations.filter((item) => item.trangThaiDuyet === 'CHO_DUYET').length,
        DA_DUYET: scopedRegistrations.filter((item) => item.trangThaiDuyet === 'DA_DUYET').length,
        TU_CHOI: scopedRegistrations.filter((item) => item.trangThaiDuyet === 'TU_CHOI').length,
      });
      const filteredRegistrations =
        statusFilter === 'ALL'
          ? scopedRegistrations
          : scopedRegistrations.filter((item) => item.trangThaiDuyet === statusFilter);
      const result = paginateItems(filteredRegistrations, page, '5');
      setRegistrations(result.items);
      setPagination({
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      });
      if (result.page !== page) setPage(result.page);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách đơn đăng ký');
    } finally {
      setLoading(false);
    }
  }, [page, selectedEventId, statusFilter, debouncedSearchTerm]);

  const fetchEvents = useCallback(async () => {
    try {
      const res = await apiRequest<DonationEvent[]>('/api/v1/events', {
        query: { limit: 'all' },
      });
      setEvents(filterTv2Events(res.data));
    } catch {
      // fallback
    }
  }, []);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    void fetchRegistrations();
  }, [fetchRegistrations]);

  const campaignPageSize = 5;
  const campaignPageCount = Math.max(1, Math.ceil(events.length / campaignPageSize));
  const paginatedEvents = events.slice(
    (campaignPage - 1) * campaignPageSize,
    campaignPage * campaignPageSize,
  );

  useEffect(() => {
    if (campaignPage > campaignPageCount) setCampaignPage(campaignPageCount);
  }, [campaignPage, campaignPageCount]);

  const handleApprove = async (item: DonorRegistrationItem) => {
    if (!item.hopLe84Ngay) {
      setError('Không thể duyệt: người hiến chưa đủ khoảng cách tối thiểu 84 ngày.');
      return;
    }
    setActionLoading(item.id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/events/approvals/${item.id}`, {
        method: 'PATCH',
        body: { trangThaiDuyet: 'DA_DUYET', ghiChuDuyet: 'Đủ điều kiện hiến máu theo quy định' },
      });
      const formattedStt = `#${String(item.stt).padStart(3, '0')}`;
      setNotice(`Đã phê duyệt lịch đăng ký của ${item.hoTen} — Số thứ tự ${formattedStt}. Bạn có thể in phiếu STT ngay!`);
      setPrintingTicketItem({ ...item, trangThaiDuyet: 'DA_DUYET' });
      await fetchRegistrations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Phê duyệt thất bại');
    } finally {
      setActionLoading(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectingItem) return;
    setActionLoading(rejectingItem.id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/events/approvals/${rejectingItem.id}`, {
        method: 'PATCH',
        body: { trangThaiDuyet: 'TU_CHOI', ghiChuDuyet: rejectReason.trim() },
      });
      setNotice(`Đã từ chối lịch đăng ký của người hiến ${rejectingItem.hoTen}`);
      setRejectingItem(null);
      await fetchRegistrations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Từ chối thất bại');
    } finally {
      setActionLoading(null);
    }
  };

  const handleBulkApprove = async () => {
    if (!window.confirm('Bạn có chắc chắn muốn phê duyệt tất cả các đơn đăng ký đang chờ?')) return;
    setActionLoading('bulk');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ approvedCount: number }>('/api/v1/events/approvals/bulk-approve', {
        method: 'POST',
        body: { eventId: selectedEventId || undefined },
      });
      setNotice(`Đã phê duyệt ${res.data.approvedCount} đơn đăng ký đủ điều kiện 84 ngày.`);
      await fetchRegistrations();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Phê duyệt hàng loạt thất bại');
    } finally {
      setActionLoading(null);
    }
  };

  const handleCampaignStatusChange = async (eventId: string, newStatus: EventStatus) => {
    try {
      await apiRequest(`/api/v1/events/${eventId}/status`, {
        method: 'PATCH',
        body: { trangThai: newStatus },
      });
      setNotice(
        newStatus === 'CANCELLED' ? 'Đã hủy chiến dịch hiến máu' : 'Đã khôi phục chiến dịch hiến máu',
      );
      await fetchEvents();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật trạng thái chiến dịch thất bại');
    }
  };

  // Stats calculation
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarCheck className="h-6 w-6 text-rose-600" />
            Duyệt Lịch Đăng Ký &amp; Kế Hoạch Chiến Dịch
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Nhiệm vụ Hội Chữ Thập Đỏ: Tiếp nhận đơn đăng ký, kiểm tra điều kiện an toàn 84 ngày và phê duyệt lịch hẹn
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:pr-14 -mt-2">
          <button
            type="button"
            onClick={() => void fetchRegistrations()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={() => void handleBulkApprove()}
            disabled={actionLoading === 'bulk'}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer shadow-sm transition disabled:opacity-50"
          >
            <Zap className="h-4 w-4" />
            {actionLoading === 'bulk' ? 'Đang duyệt...' : 'Duyệt tất cả đơn đủ điều kiện'}
          </button>
        </div>
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* Main Tabs */}
      <div className="border-b border-slate-200">
        <div className="flex gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('DONOR_REGISTRATIONS');
              setPage(1);
            }}
            className={`flex items-center gap-2 py-3 px-1 border-b-2 text-sm font-bold transition cursor-pointer ${
              activeTab === 'DONOR_REGISTRATIONS'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users className="h-4 w-4" />
            1. Duyệt lịch người hiến đăng ký
            {statusCounts.CHO_DUYET > 0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs text-white font-black animate-pulse">
                {statusCounts.CHO_DUYET} chờ
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('CAMPAIGN_SCHEDULES');
              setCampaignPage(1);
            }}
            className={`flex items-center gap-2 py-3 px-1 border-b-2 text-sm font-bold transition cursor-pointer ${
              activeTab === 'CAMPAIGN_SCHEDULES'
                ? 'border-rose-600 text-rose-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <CalendarDays className="h-4 w-4" />
            2. Duyệt lịch tổ chức chiến dịch ({events.length})
          </button>
        </div>
      </div>

      {activeTab === 'DONOR_REGISTRATIONS' ? (
        <Card className="p-5 space-y-4 shadow-sm">
          {/* Quick Filter Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'ALL', label: 'Tất cả trạng thái', count: statusCounts.ALL },
                { id: 'CHO_DUYET', label: '⏳ Chờ duyệt lịch (Ưu tiên)', count: statusCounts.CHO_DUYET },
                { id: 'DA_DUYET', label: '✓ Đã duyệt lịch', count: statusCounts.DA_DUYET },
                { id: 'TU_CHOI', label: '✕ Đã từ chối', count: statusCounts.TU_CHOI },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id as any);
                    setPage(1);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                    statusFilter === tab.id
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-500 font-medium">
              {pagination ? `Hiển thị trang ${pagination.page}/${pagination.totalPages} (${pagination.total} bản ghi)` : ''}
            </div>
          </div>

          {/* Search & Event Filters */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo Họ tên, CCCD, Số điện thoại người hiến..."
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2 text-xs sm:text-sm focus:border-rose-500 focus:outline-none bg-white"
              />
            </div>

            <select
              value={selectedEventId}
              onChange={(e) => {
                setSelectedEventId(e.target.value);
                setPage(1);
              }}
              aria-label="Lọc theo chiến dịch"
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-700"
            >
              <option value="">Tất cả chiến dịch hiến máu</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.tenSuKien} ({ev.maSuKien})
                </option>
              ))}
            </select>
          </div>

          {/* Registrations Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 uppercase text-slate-500 text-[11px] bg-slate-50/50">
                <tr>
                  <th className="py-3 px-3 text-center">STT</th>
                  <th className="py-3 px-3">Người hiến máu</th>
                  <th className="py-3 px-3">Chiến dịch &amp; Địa điểm</th>
                  <th className="py-3 px-3">Thể tích</th>
                  <th className="py-3 px-3">Khoảng cách 84 ngày</th>
                  <th className="py-3 px-3">Khai báo sức khỏe</th>
                  <th className="py-3 px-3 text-center">Trạng thái duyệt</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Đang tải danh sách đơn đăng ký duyệt lịch...
                    </td>
                  </tr>
                ) : registrations.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      Không tìm thấy đơn đăng ký nào phù hợp với bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  registrations.map((item) => {
                    const isChoDuyet = item.trangThaiDuyet === 'CHO_DUYET';
                    const isDaDuyet = item.trangThaiDuyet === 'DA_DUYET';

                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-slate-50/80 transition ${
                          isChoDuyet ? 'bg-amber-50/20' : ''
                        }`}
                      >
                        {/* Số thứ tự */}
                        <td className="py-3 px-3 text-center">
                          <span className="inline-flex items-center justify-center rounded-xl bg-rose-50 border border-rose-200 px-2.5 py-1 font-mono text-sm font-black text-[#D31820] tabular-nums">
                            #{String(item.stt).padStart(3, '0')}
                          </span>
                        </td>

                        {/* Người hiến */}
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 text-sm">{item.hoTen}</div>
                          <div className="text-[11px] font-mono text-slate-500">CCCD: {item.cccd}</div>
                          {item.soDienThoai && (
                            <div className="text-[11px] text-slate-600 flex items-center gap-1 mt-0.5">
                              <Phone className="h-2.5 w-2.5 text-slate-400" />
                              {item.soDienThoai}
                            </div>
                          )}
                          {item.nhomMau && (
                            <div className="mt-1">
                              <BloodGroupPill group={item.nhomMau} rh={item.rhFactor || '+'} />
                            </div>
                          )}
                        </td>

                        {/* Chiến dịch */}
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900 max-w-[200px] leading-tight line-clamp-2">
                            {item.tenSuKien}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                            <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                            <span>{item.ngayToChuc?.slice(0, 10)}</span>
                            {item.thoiGianCheckIn && (
                              <span className="font-medium text-slate-600">
                                •{' '}
                                {new Date(item.thoiGianCheckIn).toLocaleTimeString('vi-VN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-start gap-1">
                            <MapPin className="h-3 w-3 text-slate-400 shrink-0 mt-0.5" />
                            <span className="line-clamp-1">{item.diaDiem}</span>
                          </div>
                        </td>

                        {/* Thể tích thực tế (chỉ hiện sau khi hiến máu xong) */}
                        <td className="py-3 px-3 whitespace-nowrap">
                          {item.buocHienTai === 'HOAN_THANH' && item.theTichThucTe ? (
                            <span className="inline-flex items-center gap-1 font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg text-xs">
                              <Heart className="h-3 w-3 fill-rose-500 text-rose-500" />
                              {item.theTichThucTe} ml
                            </span>
                          ) : (
                            <span className="text-slate-400 font-medium">---</span>
                          )}
                        </td>

                        {/* Chu kỳ 84 ngày */}
                        <td className="py-3 px-3">
                          {item.hopLe84Ngay ? (
                            <div className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Đủ 84 ngày
                              {item.soNgayTuLanHienTruoc !== null ? ` (${item.soNgayTuLanHienTruoc} ngày)` : ''}
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              Chưa đủ 84 ngày
                              {item.soNgayTuLanHienTruoc !== null ? ` (${item.soNgayTuLanHienTruoc}/84)` : ''}
                            </div>
                          )}
                        </td>

                        {/* Khai báo sức khỏe */}
                        <td className="py-3 px-3 max-w-[200px]">
                          <p className="text-[11px] text-slate-700 line-clamp-2 italic">
                            &ldquo;{item.khaiBaoSucKhoe || 'Bình thường, không có tiền sử bệnh lý'}&rdquo;
                          </p>
                        </td>

                        {/* Trạng thái duyệt */}
                        <td className="py-3 px-3 text-center">
                          <Badge tone={APPROVAL_TONE[item.trangThaiDuyet]}>
                            {APPROVAL_LABEL[item.trangThaiDuyet]}
                          </Badge>
                          {item.nguoiDuyet && (
                            <div className="text-[10px] text-slate-400 mt-1">
                              Bởi: {item.nguoiDuyet.split('@')[0]}
                            </div>
                          )}
                          {item.ghiChuDuyet && (
                            <div className="text-[10px] text-slate-500 italic mt-0.5 line-clamp-1" title={item.ghiChuDuyet}>
                              {item.ghiChuDuyet}
                            </div>
                          )}
                        </td>

                        {/* Thao tác */}
                        <td className="py-3 px-3 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {isChoDuyet ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleApprove(item)}
                                  disabled={actionLoading === item.id || !item.hopLe84Ngay}
                                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer shadow-2xs transition disabled:opacity-50"
                                  title={
                                    item.hopLe84Ngay
                                      ? 'Phê duyệt lịch đăng ký & cấp phiếu STT'
                                      : 'Chưa đủ khoảng cách tối thiểu 84 ngày'
                                  }
                                >
                                  <UserCheck className="h-3 w-3" />
                                  Duyệt &amp; Cấp STT
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingItem(item)}
                                  disabled={actionLoading === item.id}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer shadow-2xs transition"
                                  title="Từ chối lịch đăng ký"
                                >
                                  <UserX className="h-3 w-3" />
                                  Từ chối
                                </button>
                              </>
                            ) : isDaDuyet ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPrintingTicketItem(item)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-2xs transition"
                                  title="Xem trước & In phiếu số thứ tự cho người hiến máu"
                                >
                                  <Printer className="h-3 w-3" />
                                  In phiếu STT
                                </button>
                                <Link
                                  to={`/checkin/${item.eventId}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                                >
                                  Bàn Check-in <ExternalLink className="h-3 w-3" />
                                </Link>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleApprove(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                              >
                                Duyệt lại
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={page}
            totalPages={pagination?.totalPages ?? 1}
            total={pagination?.total ?? registrations.length}
            pageSize={pagination?.limit ?? 5}
            onPageChange={setPage}
            itemLabel="đơn đăng ký"
          />
        </Card>
      ) : (
        /* Tab 2: Campaign Schedules */
        <Card className="p-5 space-y-4 shadow-sm">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Kế Hoạch Tổ Chức Chiến Dịch Hiến Máu
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Trạng thái chiến dịch tự động cập nhật theo mốc thời gian thực tế (Sắp diễn ra → Đang diễn ra → Hoàn thành). Nhân viên có thể hủy chiến dịch tại cột Thao tác nếu thay đổi kế hoạch.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 uppercase text-slate-500 text-[11px] bg-slate-50/50">
                <tr>
                  <th className="py-3 px-3">Chiến dịch / Điểm hiến</th>
                  <th className="py-3 px-3">Thời gian</th>
                  <th className="py-3 px-3">Địa điểm</th>
                  <th className="py-3 px-3 text-center">Chỉ tiêu</th>
                  <th className="py-3 px-3 text-center">Trạng thái</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedEvents.map((ev) => {
                  const effectiveStatus = computeEffectiveEventStatus(ev, nowMs);
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{ev.tenSuKien}</div>
                        <div className="text-[11px] font-mono text-slate-500">{ev.maSuKien}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <div>{ev.ngayToChuc?.slice(0, 10)}</div>
                        <div className="text-[11px] text-slate-500">
                          {ev.gioBatDau?.slice(0, 5)} - {ev.gioKetThuc?.slice(0, 5)}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        <div>{ev.diaDiem}</div>
                        {ev.diaChiChiTiet && (
                          <div className="text-[11px] text-slate-500">{ev.diaChiChiTiet}</div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center font-bold tabular-nums text-slate-900">
                        {ev.chiTieuSoLuong} túi
                      </td>
                      <td className="py-3 px-3 text-center">
                        <Badge
                          tone={
                            effectiveStatus === 'ACTIVE'
                              ? 'emerald'
                              : effectiveStatus === 'UPCOMING'
                                ? 'blue'
                                : effectiveStatus === 'CANCELLED'
                                  ? 'red'
                                  : 'slate'
                          }
                        >
                          {effectiveStatus === 'ACTIVE'
                            ? 'Đang diễn ra'
                            : effectiveStatus === 'UPCOMING'
                              ? 'Sắp diễn ra'
                              : effectiveStatus === 'CANCELLED'
                                ? 'Đã hủy'
                                : 'Hoàn thành'}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-grid grid-cols-[96px_88px] items-center gap-1.5">
                          {effectiveStatus === 'UPCOMING' || effectiveStatus === 'ACTIVE' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCampaignStatusChange(ev.id, 'CANCELLED')}
                                className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                              >
                                <Ban className="h-3.5 w-3.5 shrink-0" />
                                Hủy
                              </button>
                              <Link
                                to={`/checkin/${ev.id}`}
                                className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Check-in <ExternalLink className="h-3 w-3 shrink-0" />
                              </Link>
                            </>
                          ) : effectiveStatus === 'CANCELLED' ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCampaignStatusChange(
                                    ev.id,
                                    computeEffectiveEventStatus({ ...ev, trangThai: 'UPCOMING' }, nowMs),
                                  )
                                }
                                className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                                Khôi phục
                              </button>
                              <span
                                aria-hidden="true"
                                className="inline-flex h-8 w-full items-center justify-center text-xs text-slate-300 select-none"
                              >
                                —
                              </span>
                            </>
                          ) : (
                            <span className="col-span-2 inline-flex h-8 w-full items-center justify-center text-[11px] text-slate-400 italic">
                              Đã kết thúc
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={campaignPage}
            totalPages={campaignPageCount}
            total={events.length}
            pageSize={campaignPageSize}
            onPageChange={setCampaignPage}
            itemLabel="chiến dịch"
          />
        </Card>
      )}

      {/* Reject Modal */}
      {rejectingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md p-6 space-y-4 shadow-xl">
            <div className="flex items-center gap-2 font-bold text-base text-slate-900">
              <AlertCircle className="h-5 w-5 text-rose-600" />
              Từ chối lịch đăng ký hiến máu
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Bạn đang từ chối lịch đăng ký của người hiến{' '}
              <strong className="text-slate-900 font-bold">{rejectingItem.hoTen}</strong> (CCCD: {rejectingItem.cccd}). Vui lòng nhập lý do để thông báo cho người hiến:
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lý do từ chối:</label>
              <select
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-800 mb-2"
              >
                <option value="Chưa đủ khoảng cách hồi phục an toàn 84 ngày">Chưa đủ khoảng cách 84 ngày</option>
                <option value="Đã đủ chỉ tiêu số lượng tiếp nhận tại điểm hiến này">Đã đủ chỉ tiêu số lượng</option>
                <option value="Tiền sử sức khỏe tạm thời chưa phù hợp theo lời khai">Tiền sử sức khỏe chưa phù hợp</option>
                <option value="Trùng lịch đăng ký ở chiến dịch khác">Trùng lịch ở chiến dịch khác</option>
              </select>

              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Nhập lý do chi tiết..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRejectingItem(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={() => void handleRejectConfirm()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-sm"
              >
                Xác nhận từ chối
              </button>
            </div>
          </Card>
        </div>
      )}
      {/* Printable STT Ticket Modal */}
      {printingTicketItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-base text-slate-900">
                <Printer className="h-5 w-5 text-rose-600" />
                In Phiếu Số Thứ Tự Hiến Máu
              </div>
              <button
                type="button"
                onClick={() => setPrintingTicketItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div
              id="printable-stt-ticket"
              className="rounded-2xl border-2 border-dashed border-slate-300 bg-white p-5 text-center space-y-3"
            >
              <div className="border-b border-slate-200 pb-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Hội Chữ Thập Đỏ Thành phố Đồng Nai — SmartBlood
                </div>
                <div className="text-sm font-extrabold uppercase text-[#00558F] mt-0.5">
                  Phiếu Số Thứ Tự Khám &amp; Hiến Máu
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-slate-500">
                  Số thứ tự của bạn
                </div>
                <div className="text-5xl font-black tracking-tight text-[#D31820] tabular-nums my-1">
                  #{String(printingTicketItem.stt).padStart(3, '0')}
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  ✓ Đã duyệt lịch — Chờ khám lâm sàng
                </span>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-left text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Người hiến:</span>
                  <strong className="text-slate-900 uppercase text-right">{printingTicketItem.hoTen}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Số CCCD:</span>
                  <span className="font-mono font-semibold text-slate-800">{printingTicketItem.cccd}</span>
                </div>
                {printingTicketItem.soDienThoai && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Điện thoại:</span>
                    <span className="font-mono text-slate-800">{printingTicketItem.soDienThoai}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2 border-t border-slate-200 pt-1.5">
                  <span className="text-slate-500 shrink-0">Chiến dịch:</span>
                  <span className="font-semibold text-[#00558F] text-right">{printingTicketItem.tenSuKien}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">Địa điểm:</span>
                  <span className="text-slate-700 text-right">{printingTicketItem.diaDiem}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Ngày tổ chức:</span>
                  <span className="font-mono text-slate-700">{printingTicketItem.ngayToChuc?.slice(0, 10)}</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                Vui lòng giữ phiếu này và theo dõi số thứ tự <strong className="text-[#D31820]">#{String(printingTicketItem.stt).padStart(3, '0')}</strong> trên Bảng TV tại khu vực Khám lâm sàng.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPrintingTicketItem(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-sm"
              >
                <Printer className="h-4 w-4" />
                In phiếu STT ngay
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
