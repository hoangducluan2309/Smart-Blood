import {
  Ban,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { Alert, Badge, Card } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiDownloadBlob, apiRequest, ApiClientError } from '../lib/api';
import { computeEffectiveEventStatus, getTodayVnIsoDate } from '../lib/formatters';
import { filterTv2Events, isTv2CheckIn, paginateItems } from '../lib/tv2DataScope';
import type {
  DonationEvent,
  DonorRegistrationItem,
  EventProgress,
  EventStatus,
  PaginationMeta,
} from '../types/api';

const STATUS_TONE: Record<EventStatus, 'blue' | 'emerald' | 'slate' | 'red'> = {
  UPCOMING: 'blue',
  ACTIVE: 'emerald',
  COMPLETED: 'slate',
  CANCELLED: 'red',
};

const STATUS_LABEL: Record<EventStatus, string> = {
  UPCOMING: 'UPCOMING · Sắp diễn ra',
  ACTIVE: 'ACTIVE · Đang diễn ra',
  COMPLETED: 'COMPLETED · Hoàn thành',
  CANCELLED: 'CANCELLED · Đã hủy',
};

interface EventFormState {
  tenSuKien: string;
  diaDiem: string;
  diaChiChiTiet: string;
  ngayToChuc: string;
  gioBatDau: string;
  gioKetThuc: string;
  chiTieuSoLuong: number;
  ghiChu: string;
}

function createEmptyEventForm(): EventFormState {
  return {
    tenSuKien: '',
    diaDiem: '',
    diaChiChiTiet: '',
    ngayToChuc: '',
    gioBatDau: '07:30',
    gioKetThuc: '11:30',
    chiTieuSoLuong: 100,
    ghiChu: '',
  };
}

function EventFormFields({
  form,
  onChange,
  minDate,
}: {
  form: EventFormState;
  onChange: (next: EventFormState) => void;
  minDate?: string;
}) {
  return (
    <>
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-slate-700 mb-1">Tên sự kiện</label>
        <input
          type="text"
          required
          minLength={3}
          maxLength={200}
          value={form.tenSuKien}
          onChange={(e) => onChange({ ...form, tenSuKien: e.target.value })}
          placeholder="Ngày hội Giọt Hồng Đồng Nai"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Địa điểm</label>
        <input
          type="text"
          required
          minLength={3}
          maxLength={200}
          value={form.diaDiem}
          onChange={(e) => onChange({ ...form, diaDiem: e.target.value })}
          placeholder="Trung tâm Hội nghị Biên Hòa"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Địa chỉ chi tiết</label>
        <input
          type="text"
          maxLength={300}
          value={form.diaChiChiTiet}
          onChange={(e) => onChange({ ...form, diaChiChiTiet: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Ngày tổ chức</label>
        <input
          type="date"
          required
          min={minDate}
          value={form.ngayToChuc}
          onChange={(e) => onChange({ ...form, ngayToChuc: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
        <p className="mt-1 text-xs text-slate-500">
          {form.ngayToChuc
            ? `Ngày đã chọn: ${form.ngayToChuc.split('-').reverse().join('/')} (ngày/tháng/năm)`
            : 'Mẹo: Bấm biểu tượng lịch hoặc nhập theo định dạng trình duyệt (EN: MM/DD/YYYY)'}
        </p>
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">
          Chỉ tiêu (đơn vị máu)
        </label>
        <input
          type="number"
          required
          min={1}
          value={form.chiTieuSoLuong}
          onChange={(e) => onChange({ ...form, chiTieuSoLuong: Number(e.target.value) })}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Giờ bắt đầu</label>
        <input
          type="time"
          required
          value={form.gioBatDau}
          onChange={(e) => onChange({ ...form, gioBatDau: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1">Giờ kết thúc</label>
        <input
          type="time"
          required
          value={form.gioKetThuc}
          onChange={(e) => onChange({ ...form, gioKetThuc: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
      <div className="sm:col-span-2">
        <label className="block text-sm font-medium text-slate-700 mb-1">Ghi chú</label>
        <input
          type="text"
          maxLength={500}
          value={form.ghiChu}
          onChange={(e) => onChange({ ...form, ghiChu: e.target.value })}
          placeholder="Ghi chú thêm (không bắt buộc)"
          className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
        />
      </div>
    </>
  );
}

function getPublicQrBaseUrl(): string {
  const configured = (import.meta.env.VITE_PUBLIC_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') {
      return window.location.origin;
    }
  }
  return 'https://smartblood.click';
}

export function EventsPage() {
  const { user } = useAuth();
  const [allEvents, setAllEvents] = useState<DonationEvent[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<'10' | '20' | '50' | 'all'>('20');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [sortBy, setSortBy] = useState<'createdAt' | 'ngayToChuc'>('createdAt');
  const [selectedProgress, setSelectedProgress] = useState<EventProgress | null>(null);
  const [selectedQrEvent, setSelectedQrEvent] = useState<DonationEvent | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<EventFormState>(createEmptyEventForm);
  const [editingEvent, setEditingEvent] = useState<DonationEvent | null>(null);
  const [editForm, setEditForm] = useState<EventFormState>(createEmptyEventForm);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [cancellingEvent, setCancellingEvent] = useState<DonationEvent | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<DonationEvent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManageEvents = user?.vaiTro === 'ADMIN' || user?.vaiTro === 'RED_CROSS_STAFF';

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DonationEvent[]>('/api/v1/events', {
        query: {
          limit: 'all',
          search: search.trim() || undefined,
          sortOrder,
          sortBy,
        },
      });
      setAllEvents(filterTv2Events(res.data));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách sự kiện');
    } finally {
      setLoading(false);
    }
  }, [search, sortOrder, sortBy]);

  useEffect(() => {
    void fetchEvents();
  }, [fetchEvents]);

  const eventsWithAutoStatus = useMemo(
    () =>
      allEvents.map((ev) => ({
        ...ev,
        trangThai: computeEffectiveEventStatus(ev, nowMs),
      })),
    [allEvents, nowMs],
  );

  const statusCounts = useMemo(
    () => ({
      ALL: eventsWithAutoStatus.length,
      ACTIVE: eventsWithAutoStatus.filter((event) => event.trangThai === 'ACTIVE').length,
      UPCOMING: eventsWithAutoStatus.filter((event) => event.trangThai === 'UPCOMING').length,
      COMPLETED: eventsWithAutoStatus.filter((event) => event.trangThai === 'COMPLETED').length,
      CANCELLED: eventsWithAutoStatus.filter((event) => event.trangThai === 'CANCELLED').length,
    }),
    [eventsWithAutoStatus],
  );

  const paginatedResult = useMemo(() => {
    const filteredEvents = statusFilter
      ? eventsWithAutoStatus.filter((event) => event.trangThai === statusFilter)
      : eventsWithAutoStatus;
    return paginateItems(filteredEvents, page, limit);
  }, [eventsWithAutoStatus, statusFilter, page, limit]);

  const events = paginatedResult.items;
  const pagination: PaginationMeta = {
    page: paginatedResult.page,
    limit: paginatedResult.limit,
    total: paginatedResult.total,
    totalPages: paginatedResult.totalPages,
  };

  useEffect(() => {
    if (paginatedResult.page !== page) {
      setPage(paginatedResult.page);
    }
  }, [paginatedResult.page, page]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/v1/events', {
        method: 'POST',
        body: {
          tenSuKien: createForm.tenSuKien.trim(),
          diaDiem: createForm.diaDiem.trim(),
          diaChiChiTiet: createForm.diaChiChiTiet.trim() || undefined,
          ngayToChuc: createForm.ngayToChuc,
          gioBatDau: createForm.gioBatDau,
          gioKetThuc: createForm.gioKetThuc,
          chiTieuSoLuong: Number(createForm.chiTieuSoLuong),
          ghiChu: createForm.ghiChu.trim() || undefined,
        },
      });
      setNotice('Tạo sự kiện hiến máu thành công');
      setShowCreate(false);
      setCreateForm(createEmptyEventForm());
      setPage(1);
      setStatusFilter('');
      setSearch('');
      setSortBy('createdAt');
      setSortOrder('desc');
      await fetchEvents();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tạo sự kiện thất bại');
    }
  };

  const openEditModal = (ev: DonationEvent) => {
    setEditError(null);
    setEditingEvent(ev);
    setEditForm({
      tenSuKien: ev.tenSuKien,
      diaDiem: ev.diaDiem,
      diaChiChiTiet: ev.diaChiChiTiet ?? '',
      ngayToChuc: ev.ngayToChuc?.slice(0, 10) ?? '',
      gioBatDau: ev.gioBatDau.slice(0, 5),
      gioKetThuc: ev.gioKetThuc.slice(0, 5),
      chiTieuSoLuong: ev.chiTieuSoLuong,
      ghiChu: ev.ghiChu ?? '',
    });
  };

  const handleUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    setEditError(null);
    setNotice(null);
    setSavingEdit(true);
    try {
      await apiRequest(`/api/v1/events/${editingEvent.id}`, {
        method: 'PUT',
        body: {
          tenSuKien: editForm.tenSuKien.trim(),
          diaDiem: editForm.diaDiem.trim(),
          diaChiChiTiet: editForm.diaChiChiTiet.trim() || undefined,
          ngayToChuc: editForm.ngayToChuc,
          gioBatDau: editForm.gioBatDau,
          gioKetThuc: editForm.gioKetThuc,
          chiTieuSoLuong: Number(editForm.chiTieuSoLuong),
          ghiChu: editForm.ghiChu.trim() || undefined,
        },
      });
      setNotice(`Đã cập nhật sự kiện ${editingEvent.maSuKien}`);
      if (selectedProgress?.eventId === editingEvent.id) {
        setSelectedProgress((prev) =>
          prev
            ? {
                ...prev,
                tenSuKien: editForm.tenSuKien.trim(),
                chiTieuSoLuong: Number(editForm.chiTieuSoLuong),
              }
            : null,
        );
      }
      setEditingEvent(null);
      await fetchEvents();
    } catch (err) {
      setEditError(err instanceof ApiClientError ? err.message : 'Cập nhật sự kiện thất bại');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingEvent) return;
    setError(null);
    setNotice(null);
    setDeleting(true);
    try {
      await apiRequest(`/api/v1/events/${deletingEvent.id}`, { method: 'DELETE' });
      setNotice(`Đã xóa sự kiện ${deletingEvent.maSuKien}`);
      if (selectedProgress?.eventId === deletingEvent.id) setSelectedProgress(null);
      if (selectedQrEvent?.id === deletingEvent.id) setSelectedQrEvent(null);
      setDeletingEvent(null);
      await fetchEvents();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xóa sự kiện thất bại');
      setDeletingEvent(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleViewProgress = async (eventId: string) => {
    try {
      const event = events.find((item) => item.id === eventId);
      if (!event) return;
      const res = await apiRequest<DonorRegistrationItem[]>('/api/v1/events/approvals', {
        query: { eventId, limit: 'all' },
      });
      const registrations = res.data.filter(isTv2CheckIn);
      const countStep = (step: string) =>
        registrations.filter((item) => item.buocHienTai === step).length;
      setSelectedProgress({
        eventId: event.id,
        maSuKien: event.maSuKien,
        tenSuKien: event.tenSuKien,
        trangThai: event.trangThai,
        chiTieuSoLuong: event.chiTieuSoLuong,
        tongCheckIn: registrations.length,
        choKham: countStep('CHO_KHAM'),
        choXetNghiem: countStep('CHO_XET_NGHIEM'),
        choLayMau: countStep('CHO_LAY_MAU'),
        hoanThanh: countStep('HOAN_THANH'),
        tamHoan: countStep('TAM_HOAN'),
        tongTuiMau: countStep('HOAN_THANH'),
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải tiến độ');
    }
  };

  const handleDownloadQr = async (eventId: string) => {
    try {
      const originParam = `&baseUrl=${encodeURIComponent(getPublicQrBaseUrl())}`;
      const blob = await apiDownloadBlob(
        `/api/v1/events/${eventId}/qr-download?format=png${originParam}`,
        false,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `event-${eventId}.png`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tải mã QR thất bại');
    }
  };

  const handleConfirmCancelEvent = async () => {
    if (!cancellingEvent) return;
    setError(null);
    setNotice(null);
    setUpdatingStatusId(cancellingEvent.id);
    try {
      await apiRequest(`/api/v1/events/${cancellingEvent.id}/status`, {
        method: 'PATCH',
        body: { trangThai: 'CANCELLED' },
      });
      setNotice(`Đã hủy sự kiện ${cancellingEvent.maSuKien}`);
      setCancellingEvent(null);
      await fetchEvents();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Hủy sự kiện thất bại');
      setCancellingEvent(null);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleRestoreEvent = async (ev: DonationEvent) => {
    setError(null);
    setNotice(null);
    setUpdatingStatusId(ev.id);
    try {
      const restoredStatus = computeEffectiveEventStatus({ ...ev, trangThai: 'UPCOMING' }, nowMs);
      await apiRequest(`/api/v1/events/${ev.id}/status`, {
        method: 'PATCH',
        body: { trangThai: restoredStatus },
      });
      setNotice(`Đã khôi phục sự kiện ${ev.maSuKien}`);
      await fetchEvents();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Khôi phục sự kiện thất bại');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-rose-600" />
            Quản lý Sự kiện &amp; Mã QR
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tạo điểm hiến máu, xuất mã QR check-in và theo dõi tiến độ tiếp nhận
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchEvents()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </button>
          {user?.vaiTro !== 'HOSPITAL_STAFF' ? (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Tạo sự kiện
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-purple-50 border border-purple-200 px-3 py-2 text-xs font-bold text-purple-700">
              Bác sĩ: Quyền Tham vấn chiến dịch (RBAC)
            </span>
          )}
        </div>
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {showCreate && (
        <Card className="p-6">
          <h2 className="font-bold text-slate-900 mb-4">Tạo sự kiện hiến máu mới</h2>
          <form onSubmit={handleCreate} className="grid sm:grid-cols-2 gap-4">
            <EventFormFields
              form={createForm}
              onChange={setCreateForm}
              minDate={getTodayVnIsoDate()}
            />
            <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Lưu sự kiện
              </button>
            </div>
          </form>
        </Card>
      )}

      {selectedProgress && (
        <Card className="p-5 border-rose-200 bg-rose-50/40">
          <div className="flex items-center justify-between mb-3">
            <div>
              <span className="text-xs font-mono text-slate-500">{selectedProgress.maSuKien}</span>
              <h3 className="font-bold text-slate-900">{selectedProgress.tenSuKien}</h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedProgress(null)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              Đóng
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-center">
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Tổng Check-in</div>
              <div className="text-xl font-bold tabular-nums">{selectedProgress.tongCheckIn}</div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Chờ khám</div>
              <div className="text-xl font-bold tabular-nums text-sky-600">
                {selectedProgress.choKham}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Chờ XN</div>
              <div className="text-xl font-bold tabular-nums text-amber-600">
                {selectedProgress.choXetNghiem}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Chờ lấy máu</div>
              <div className="text-xl font-bold tabular-nums text-indigo-600">
                {selectedProgress.choLayMau}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Túi máu thu được</div>
              <div className="text-xl font-bold tabular-nums text-emerald-600">
                {selectedProgress.tongTuiMau}/{selectedProgress.chiTieuSoLuong}
              </div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200">
              <div className="text-xs text-slate-500">Tạm hoãn</div>
              <div className="text-xl font-bold tabular-nums text-rose-600">
                {selectedProgress.tamHoan}
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4 space-y-4">
        {/* Quick Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: '', label: 'Tất cả trạng thái', count: statusCounts.ALL },
              { id: 'ACTIVE', label: '★ Đang diễn ra (ACTIVE)', count: statusCounts.ACTIVE },
              { id: 'UPCOMING', label: 'Sắp diễn ra (UPCOMING)', count: statusCounts.UPCOMING },
              { id: 'COMPLETED', label: 'Đã hoàn thành (COMPLETED)', count: statusCounts.COMPLETED },
              { id: 'CANCELLED', label: 'Đã hủy (CANCELLED)', count: statusCounts.CANCELLED },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer transition ${
                  statusFilter === tab.id
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                    statusFilter === tab.id
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 font-medium">
            {pagination ? `Tổng ${pagination.total} sự kiện` : ''}
          </div>
        </div>

        {/* Search & Advanced Filters Bar */}
        <div className="flex flex-wrap gap-2.5 items-center">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm theo tên sự kiện, mã sự kiện, địa điểm..."
              className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2 text-sm focus:border-rose-500 focus:outline-none"
            />
          </div>

          <select
            value={`${sortBy}-${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split('-') as ['createdAt' | 'ngayToChuc', 'desc' | 'asc'];
              setSortBy(sb);
              setSortOrder(so);
              setPage(1);
            }}
            aria-label="Thứ tự sắp xếp"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-700"
          >
            <option value="createdAt-desc">Mới tạo nhất trước</option>
            <option value="ngayToChuc-desc">Ngày tổ chức mới nhất</option>
            <option value="ngayToChuc-asc">Ngày tổ chức gần nhất</option>
            <option value="createdAt-asc">Cũ nhất trước</option>
          </select>

          <select
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value as '10' | '20' | '50' | 'all');
              setPage(1);
            }}
            aria-label="Số bản ghi mỗi trang"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium bg-white text-slate-700"
          >
            <option value="10">10 / trang</option>
            <option value="20">20 / trang</option>
            <option value="50">50 / trang</option>
            <option value="all">Hiển thị tất cả</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-4">Sự kiện</th>
                <th className="py-3 pr-4">Thời gian &amp; Địa điểm</th>
                <th className="py-3 pr-4">Trạng thái</th>
                <th className="py-3 pr-4">Mã QR</th>
                <th className="py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Đang tải sự kiện...
                  </td>
                </tr>
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Không tìm thấy sự kiện nào phù hợp với bộ lọc
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 pr-4">
                      <div className="font-semibold text-slate-900">{ev.tenSuKien}</div>
                      <div className="text-xs font-mono text-slate-500">{ev.maSuKien}</div>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-600">
                      <div>
                        {ev.ngayToChuc?.slice(0, 10)} ({ev.gioBatDau} - {ev.gioKetThuc})
                      </div>
                      <div className="text-xs text-slate-500">{ev.diaDiem}</div>
                    </td>
                    <td className="py-3.5 pr-4 whitespace-nowrap">
                      <Badge tone={STATUS_TONE[ev.trangThai]}>{STATUS_LABEL[ev.trangThai]}</Badge>
                    </td>
                    <td className="py-3.5 pr-4 min-w-[145px] whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedQrEvent(ev)}
                          aria-label={`Xem mã QR ${ev.maSuKien}`}
                          title="Bấm để xem mã QR"
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50/60 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer transition-colors"
                        >
                          <QrCode className="h-3.5 w-3.5 text-rose-600" />
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDownloadQr(ev.id)}
                          className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Tải QR
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 text-right whitespace-nowrap">
                      {canManageEvents ? (
                        <div className="inline-grid grid-cols-[74px_64px_96px_64px] items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleViewProgress(ev.id)}
                            className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-slate-900 bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                          >
                            Tiến độ
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(ev)}
                            aria-label={`Sửa sự kiện ${ev.maSuKien}`}
                            className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5 shrink-0" />
                            Sửa
                          </button>
                          {ev.trangThai === 'UPCOMING' || ev.trangThai === 'ACTIVE' ? (
                            <button
                              type="button"
                              disabled={updatingStatusId === ev.id}
                              onClick={() => setCancellingEvent(ev)}
                              aria-label={`Hủy sự kiện ${ev.maSuKien}`}
                              className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
                            >
                              <Ban className="h-3.5 w-3.5 shrink-0" />
                              Hủy
                            </button>
                          ) : ev.trangThai === 'CANCELLED' ? (
                            <button
                              type="button"
                              disabled={updatingStatusId === ev.id}
                              onClick={() => void handleRestoreEvent(ev)}
                              aria-label={`Khôi phục sự kiện ${ev.maSuKien}`}
                              className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                              Khôi phục
                            </button>
                          ) : (
                            <span
                              aria-hidden="true"
                              className="inline-flex h-8 w-full items-center justify-center text-xs text-slate-300 select-none"
                            >
                              —
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletingEvent(ev)}
                            aria-label={`Xóa sự kiện ${ev.maSuKien}`}
                            className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" />
                            Xóa
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleViewProgress(ev.id)}
                          className="inline-flex h-8 w-[74px] items-center justify-center rounded-lg border border-slate-900 bg-slate-900 px-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                        >
                          Tiến độ
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {pagination && pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-xs text-slate-600">
            <div>
              Hiển thị{' '}
              <span className="font-semibold text-slate-800">
                {(pagination.page - 1) * (limit === 'all' ? pagination.total : Number(limit)) + 1}
              </span>{' '}
              -{' '}
              <span className="font-semibold text-slate-800">
                {Math.min(
                  pagination.page * (limit === 'all' ? pagination.total : Number(limit)),
                  pagination.total,
                )}
              </span>{' '}
              trên tổng số{' '}
              <span className="font-semibold text-slate-800">{pagination.total}</span> sự kiện
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Trước
              </button>

              <div className="flex items-center gap-1">
                {Array.from({ length: pagination.totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === pagination.totalPages || Math.abs(p - page) <= 2)
                  .map((p, idx, arr) => (
                    <span key={p} className="flex items-center">
                      {idx > 0 && arr[idx - 1] !== p - 1 && (
                        <span className="px-1 text-slate-400">...</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setPage(p)}
                        className={`min-w-[28px] h-7 rounded-lg text-xs font-semibold cursor-pointer ${
                          page === p
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {p}
                      </button>
                    </span>
                  ))}
              </div>

              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => Math.min(p + 1, pagination.totalPages))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                Sau
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </Card>

      {selectedQrEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="event-qr-title"
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="event-qr-title" className="font-semibold text-slate-900">
                  Mã QR chiến dịch
                </h2>
                <p className="mt-1 text-xs text-slate-500">{selectedQrEvent.tenSuKien}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedQrEvent(null)}
                aria-label="Đóng mã QR"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 flex justify-center rounded-lg border border-slate-200 bg-white p-3">
              <img
                src={`/api/v1/events/${selectedQrEvent.id}/qr-download?format=png&baseUrl=${encodeURIComponent(getPublicQrBaseUrl())}`}
                alt={`Mã QR ${selectedQrEvent.maSuKien}`}
                className="h-64 w-64 object-contain"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleDownloadQr(selectedQrEvent.id)}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-md bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Tải xuống QR
            </button>
          </div>
        </div>
      )}

      {editingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-event-title"
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 id="edit-event-title" className="text-lg font-bold text-slate-900">
                  Sửa thông tin sự kiện
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{editingEvent.maSuKien}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                aria-label="Đóng hộp thoại sửa sự kiện"
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {editError && (
              <div className="mb-4">
                <Alert tone="error" message={editError} />
              </div>
            )}
            <form onSubmit={handleUpdate} className="grid sm:grid-cols-2 gap-4">
              <EventFormFields form={editForm} onChange={setEditForm} />
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditingEvent(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cancellingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-event-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 id="cancel-event-title" className="text-lg font-bold text-slate-900">
              Xác nhận hủy sự kiện
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc chắn muốn hủy sự kiện{' '}
              <span className="font-semibold text-slate-900">{cancellingEvent.tenSuKien}</span> (
              <span className="font-mono text-xs">{cancellingEvent.maSuKien}</span>)?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Sự kiện sau khi hủy sẽ ngừng tiếp nhận đăng ký và check-in. Bạn vẫn có thể bấm Khôi
              phục lại nếu cần.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={updatingStatusId === cancellingEvent.id}
                onClick={() => setCancellingEvent(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={updatingStatusId === cancellingEvent.id}
                onClick={() => void handleConfirmCancelEvent()}
                className="rounded-xl bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
              >
                {updatingStatusId === cancellingEvent.id ? 'Đang hủy...' : 'Xác nhận hủy'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deletingEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-event-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 id="delete-event-title" className="text-lg font-bold text-slate-900">
              Xác nhận xóa sự kiện
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa sự kiện{' '}
              <span className="font-semibold text-slate-900">{deletingEvent.tenSuKien}</span> (
              <span className="font-mono text-xs">{deletingEvent.maSuKien}</span>)?
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Lưu ý: Chỉ xóa được sự kiện chưa có người check-in. Nếu đã có hồ sơ tiếp nhận, hãy
              dùng nút Hủy ở cột Thao tác.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeletingEvent(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
