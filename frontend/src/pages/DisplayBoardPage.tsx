import {
  CalendarDays,
  CheckCircle2,
  Clock,
  HeartPulse,
  MapPin,
  MonitorPlay,
  Radio,
  Search,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';

import { Card, StepBadge } from '../components/ui';
import { apiRequest } from '../lib/api';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2Events,
  isTv2DisplayStt,
  isTv2EventId,
  isTv2MainEventId,
} from '../lib/tv2DataScope';
import type { DonationEvent } from '../types/api';

interface DisplayQueueRow {
  stt: number;
  buocHienTai: string;
  updatedAt: string;
}

export function DisplayBoardPage() {
  const { eventId: paramEventId } = useParams();
  const [events, setEvents] = useState<DonationEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [activeEventId, setActiveEventId] = useState(paramEventId ?? '');
  const [manualInput, setManualInput] = useState('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [connected, setConnected] = useState(false);
  const [rows, setRows] = useState<DisplayQueueRow[]>([]);
  const [socketError, setSocketError] = useState<string | null>(null);

  // Load public events on mount
  useEffect(() => {
    void (async () => {
      setLoadingEvents(true);
      try {
        const res = await apiRequest<DonationEvent[]>('/api/v1/events/public', { auth: false });
        const scopedEvents = filterTv2Events(res.data);
        setEvents(scopedEvents);
        if (!paramEventId && scopedEvents.length > 0) {
          const savedId = sessionStorage.getItem('smartblood_display_event_id');
          const matchedSaved = savedId
            ? scopedEvents.find((event) => event.id.toLowerCase() === savedId.toLowerCase())
            : undefined;
          const first =
            matchedSaved ??
            scopedEvents.find((event) => isTv2MainEventId(event.id)) ??
            scopedEvents[0];
          setActiveEventId(first.id);
        }
      } catch {
        setEvents([]);
      } finally {
        setLoadingEvents(false);
      }
    })();
  }, [paramEventId]);

  const fetchDisplayQueue = useCallback(async (eventId: string) => {
    try {
      const res = await apiRequest<DisplayQueueRow[]>(
        `/api/v1/events/${eventId}/display-queue`,
        { auth: false },
      );
      if (res.data) {
        setRows(
          isTv2EventId(eventId)
            ? res.data.filter((row) => isTv2DisplayStt(eventId, row.stt))
            : res.data,
        );
      }
    } catch {
      // queue might be empty initially
    }
  }, []);

  // Load initial queue, subscribe to realtime display updates, and keep periodic/focus sync
  useEffect(() => {
    if (!activeEventId) return;
    setSocketError(null);
    try {
      sessionStorage.setItem('smartblood_display_event_id', activeEventId);
    } catch {}

    void fetchDisplayQueue(activeEventId);

    const socket = createNamespaceSocket('/display', { eventId: activeEventId });

    socket.on('connect', () => {
      setConnected(true);
      void fetchDisplayQueue(activeEventId);
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', (err) => {
      setConnected(false);
      setSocketError(err.message);
    });

    socket.on('queue:updated', (payload: { stt: number; buocHienTai: string }) => {
      if (
        isTv2EventId(activeEventId) &&
        !isTv2DisplayStt(activeEventId, payload.stt)
      ) {
        return;
      }
      setRows((prev) => {
        const filtered = prev.filter((item) => item.stt !== payload.stt);
        return [
          {
            stt: payload.stt,
            buocHienTai: payload.buocHienTai,
            updatedAt: new Date().toLocaleTimeString('vi-VN'),
          },
          ...filtered,
        ].slice(0, 36);
      });
    });

    const pollInterval = window.setInterval(() => {
      void fetchDisplayQueue(activeEventId);
    }, 5000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void fetchDisplayQueue(activeEventId);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      socket.disconnect();
    };
  }, [activeEventId, fetchDisplayQueue]);

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (manualInput.trim()) {
      setRows([]);
      setActiveEventId(manualInput.trim());
      setShowManualInput(false);
    }
  };

  const selectedEvent = events.find((e) => e.id === activeEventId);

  // Summary counts for the TV display
  const countChoKham = rows.filter((r) => r.buocHienTai === 'CHO_KHAM').length;
  const countChoXN = rows.filter((r) => r.buocHienTai === 'CHO_XET_NGHIEM').length;
  const countChoLayMau = rows.filter((r) => r.buocHienTai === 'CHO_LAY_MAU').length;
  const countHoanThanh = rows.filter((r) => r.buocHienTai === 'HOAN_THANH').length;

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#EFF6FF] via-[#F8FAFC] to-white text-slate-900 p-4 sm:p-6 md:p-8 font-sans">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white border border-slate-200 border-t-4 border-t-[#D31820] p-4 sm:p-5 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-[#D31820] flex items-center justify-center shadow-xs shrink-0">
              <MonitorPlay className="h-7 w-7 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold tracking-tight text-[#00558F]">
                  Bảng Điều Phối Hàng Đợi Hiến Máu
                </h1>
                <span className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-[#D31820]">
                  Kiosk TV
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Hiển thị số thứ tự thời gian thực • Tự động bảo mật và ẩn danh PII theo chuẩn y tế
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold border ${
                connected
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-slate-100 border-slate-200 text-slate-500'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${connected ? 'animate-pulse text-emerald-600' : ''}`} />
              {connected ? 'Đang kết nối Real-time' : 'Chưa kết nối'}
            </span>
            <Link
              to="/"
              className="text-xs font-bold text-[#00558F] hover:text-[#D31820] bg-sky-50 border border-sky-200 px-3.5 py-1.5 rounded-xl transition"
            >
              ← Trang chủ
            </Link>
          </div>
        </div>

        {/* Event Selector & Info Banner */}
        <div className="rounded-2xl border border-sky-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#00558F]">
              <CalendarDays className="h-4 w-4 text-[#D31820]" />
              <span>Sự kiện đang trình chiếu:</span>
            </div>

            <div className="flex items-center gap-2 flex-1 max-w-xl">
              {loadingEvents ? (
                <span className="text-xs text-slate-500">Đang nạp danh sách sự kiện...</span>
              ) : (
                <select
                  value={showManualInput ? 'CUSTOM' : activeEventId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'CUSTOM') {
                      setShowManualInput(true);
                    } else {
                      setShowManualInput(false);
                      setRows([]);
                      setActiveEventId(val);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs md:text-sm text-slate-900 font-semibold focus:border-[#00558F] focus:outline-none"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.tenSuKien} ({ev.maSuKien}) — {ev.diaDiem}
                    </option>
                  ))}
                  <option value="CUSTOM">-- Nhập mã Event UUID thủ công --</option>
                </select>
              )}
            </div>
          </div>

          {showManualInput && (
            <form onSubmit={handleManualSubmit} className="flex gap-2 pt-1">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                placeholder="Dán mã Event UUID vào đây..."
                className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-mono text-slate-900"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#D31820] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B8141B] cursor-pointer"
              >
                Kết nối
              </button>
            </form>
          )}

          {selectedEvent && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
              <div className="flex items-center gap-1.5 font-bold text-[#00558F]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {selectedEvent.tenSuKien} ({selectedEvent.maSuKien})
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                <span>
                  {selectedEvent.ngayToChuc?.slice(0, 10)} • {selectedEvent.gioBatDau?.slice(0, 5)} - {selectedEvent.gioKetThuc?.slice(0, 5)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                <span>{selectedEvent.diaDiem}</span>
              </div>
            </div>
          )}
        </div>

        {/* 4 Summary Counters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-sky-200 border-l-4 border-l-[#00558F] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#00558F] font-bold">
              <span>Chờ Khám Lâm Sàng</span>
              <HeartPulse className="h-4 w-4" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
              {countChoKham}
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 border-l-4 border-l-amber-500 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-amber-700 font-bold">
              <span>Chờ Xét Nghiệm</span>
              <Search className="h-4 w-4" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
              {countChoXN}
            </div>
          </div>

          <div className="rounded-2xl border border-rose-200 border-l-4 border-l-[#D31820] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-[#D31820] font-bold">
              <span>Chờ Lấy Máu</span>
              <Users className="h-4 w-4" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
              {countChoLayMau}
            </div>
          </div>

          <div className="rounded-2xl border border-emerald-200 border-l-4 border-l-emerald-600 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs text-emerald-700 font-bold">
              <span>Đã Hoàn Thành</span>
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1.5 tabular-nums">
              {countHoanThanh}
            </div>
          </div>
        </div>

        {socketError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            Lỗi kết nối Socket `/display`: {socketError}
          </div>
        )}

        {/* Live Queue Cards Grid */}
        {rows.length === 0 ? (
          <Card className="bg-white border-slate-200 p-12 sm:p-16 text-center text-slate-500 space-y-2 shadow-xs">
            <p className="text-base font-bold text-[#00558F]">
              Chưa có người hiến máu trong danh sách chờ của sự kiện này.
            </p>
            <p className="text-xs text-slate-500">
              Khi người hiến máu check-in hoặc bác sĩ cập nhật bước khám, bảng TV sẽ tự động hiển thị số thứ tự thời gian thực.
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-600 px-1 font-medium">
              <span>Tổng số {rows.length} lượt đang được điều phối</span>
              <span>Tự động làm mới bằng Socket.io</span>
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {rows.map((row) => (
                <div
                  key={row.stt}
                  className="rounded-2xl border border-slate-200 bg-white p-4 flex items-center justify-between shadow-xs hover:border-sky-300 transition"
                >
                  <div>
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Số thứ tự
                    </div>
                    <div className="text-3xl md:text-4xl font-black tabular-nums text-[#D31820] mt-0.5">
                      #{String(row.stt).padStart(3, '0')}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span>{row.updatedAt}</span>
                    </div>
                  </div>
                  <div>
                    <StepBadge step={row.buocHienTai} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
