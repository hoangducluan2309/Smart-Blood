import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  Lock,
  MailWarning,
  RefreshCw,
  ShieldAlert,
  Truck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card, PaginationControls } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { formatDateTimeVi, formatTimeVi, parseServerDate } from '../lib/formatters';
import {
  buildSosCardSeenKey,
  buildSosResponseNotificationId,
  getSeenSosCardKeys,
  markNotificationIdsRead,
  markSosCardKeysSeen,
} from '../lib/notificationReadStore';
import type {
  BloodBagLookupDetail,
  BloodType,
  EmergencyRequestRecord,
  EmergencyStockResponse,
  HospitalItem,
  RhFactor,
} from '../types/api';

const SOS_PAGE_SIZE = 5;
const LEADER_ESCALATION_MS = 120_000;

type SosFilterTab = 'ALL' | 'PENDING' | 'CON_MAU' | 'HET_MAU';

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SosPanel({
  hospitals,
  emergencies,
  inStockBags,
  onCreated,
  onPrepareDispatch,
  onRefresh,
}: {
  hospitals: HospitalItem[];
  emergencies: EmergencyRequestRecord[];
  inStockBags: BloodBagLookupDetail[];
  onCreated: (emergency: EmergencyRequestRecord) => void;
  onPrepareDispatch?: (emergency: EmergencyRequestRecord) => void;
  onRefresh: () => Promise<void> | void;
}) {
  const { user } = useAuth();
  const isAdmin = user?.vaiTro === 'ADMIN';
  const isHospitalStaff = user?.vaiTro === 'HOSPITAL_STAFF';
  const isRedCrossStaff = user?.vaiTro === 'RED_CROSS_STAFF';
  const canCreateSos = isAdmin || isHospitalStaff;
  const canRespondSos = isAdmin || isRedCrossStaff;

  const [hospitalId, setHospitalId] = useState('');
  const [bloodType, setBloodType] = useState<BloodType>('O');
  const [rhFactor, setRhFactor] = useState<RhFactor>('+');
  const [units, setUnits] = useState(2);
  const [urgency, setUrgency] = useState<'NGUY_CAP' | 'RAT_KHAN'>('NGUY_CAP');
  const [patientCaseId, setPatientCaseId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [filterTab, setFilterTab] = useState<SosFilterTab>('ALL');
  const [sosPage, setSosPage] = useState(1);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [respondError, setRespondError] = useState<string | null>(null);
  const [respondNotice, setRespondNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [seenCardKeys, setSeenCardKeys] = useState<Set<string>>(() =>
    getSeenSosCardKeys(user?.userId),
  );

  useEffect(() => {
    setSeenCardKeys(getSeenSosCardKeys(user?.userId));
  }, [user?.userId]);

  const isUnreadForCurrentUser = useCallback(
    (item: EmergencyRequestRecord): boolean => {
      if (!isHospitalStaff) return false;
      const hasResponse = Boolean(item.phanHoiKhoMau) || item.trangThaiXuLy !== 'PENDING';
      if (!hasResponse) return false;
      return !seenCardKeys.has(buildSosCardSeenKey(item).toLowerCase());
    },
    [isHospitalStaff, seenCardKeys],
  );

  const handleMarkCardSeen = useCallback(
    (item: EmergencyRequestRecord) => {
      if (!isHospitalStaff) return;
      const hasResponse = Boolean(item.phanHoiKhoMau) || item.trangThaiXuLy !== 'PENDING';
      if (!hasResponse) return;
      const seenKey = buildSosCardSeenKey(item);
      if (seenCardKeys.has(seenKey.toLowerCase())) return;
      const updated = markSosCardKeysSeen(user?.userId, [seenKey]);
      setSeenCardKeys(new Set(updated));
      if (item.phanHoiKhoMau) {
        const notifId = buildSosResponseNotificationId(
          item.id,
          item.phanHoiKhoMau,
          item.thoiGianPhanHoi,
        );
        markNotificationIdsRead(user?.userId, [notifId]);
      }
    },
    [isHospitalStaff, seenCardKeys, user?.userId],
  );

  const hasPendingUnescalated = useMemo(
    () =>
      emergencies.some(
        (item) =>
          item.trangThaiXuLy === 'PENDING' &&
          !item.phanHoiKhoMau &&
          !item.thoiGianBaoLanhDao,
      ),
    [emergencies],
  );

  useEffect(() => {
    if (!hasPendingUnescalated) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasPendingUnescalated]);

  const stockCountByGroup = useMemo(() => {
    const map = new Map<string, number>();
    for (const bag of inStockBags) {
      const key = `${bag.nhomMau}${bag.rhFactor}`;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [inStockBags]);

  const counts = useMemo(() => {
    let pending = 0;
    let conMau = 0;
    let hetMau = 0;
    let unreadResponses = 0;
    for (const item of emergencies) {
      if (item.trangThaiXuLy === 'PENDING' && !item.phanHoiKhoMau) pending += 1;
      if (item.phanHoiKhoMau === 'CON_MAU') conMau += 1;
      if (item.phanHoiKhoMau === 'HET_MAU') hetMau += 1;
      if (isUnreadForCurrentUser(item)) unreadResponses += 1;
    }
    return { pending, conMau, hetMau, unreadResponses };
  }, [emergencies, isUnreadForCurrentUser]);

  const filteredEmergencies = useMemo(
    () =>
      emergencies
        .filter((item) => {
          if (filterTab === 'PENDING') {
            return item.trangThaiXuLy === 'PENDING' && !item.phanHoiKhoMau;
          }
          if (filterTab === 'CON_MAU') return item.phanHoiKhoMau === 'CON_MAU';
          if (filterTab === 'HET_MAU') return item.phanHoiKhoMau === 'HET_MAU';
          return true;
        })
        .sort((a, b) => {
          const aUnread = isUnreadForCurrentUser(a) ? 0 : 1;
          const bUnread = isUnreadForCurrentUser(b) ? 0 : 1;
          if (aUnread !== bUnread) return aUnread - bUnread;
          const aPending = a.trangThaiXuLy === 'PENDING' && !a.phanHoiKhoMau ? 0 : 1;
          const bPending = b.trangThaiXuLy === 'PENDING' && !b.phanHoiKhoMau ? 0 : 1;
          if (aPending !== bPending) return aPending - bPending;
          const aTime = parseServerDate(a.createdAt)?.getTime() ?? 0;
          const bTime = parseServerDate(b.createdAt)?.getTime() ?? 0;
          return bTime - aTime;
        }),
    [emergencies, filterTab, isUnreadForCurrentUser],
  );

  const totalPages = Math.max(1, Math.ceil(filteredEmergencies.length / SOS_PAGE_SIZE));
  const paginatedEmergencies = useMemo(
    () =>
      filteredEmergencies.slice(
        (sosPage - 1) * SOS_PAGE_SIZE,
        sosPage * SOS_PAGE_SIZE,
      ),
    [filteredEmergencies, sosPage],
  );

  useEffect(() => {
    if (sosPage > totalPages) setSosPage(totalPages);
  }, [sosPage, totalPages]);

  if (!canCreateSos && !canRespondSos) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setIsSubmitting(true);
    try {
      const response = await apiRequest<{ emergency: EmergencyRequestRecord }>(
        '/api/v1/hospital/emergency-alert',
        {
          method: 'POST',
          body: {
            hospitalId: isAdmin ? hospitalId : undefined,
            bloodType,
            rhFactor,
            unitsNeeded: units,
            urgencyLevel: urgency,
            patientCaseId: patientCaseId.trim(),
          },
        },
      );
      setNotice(
        isAdmin
          ? 'Đã tạo lệnh SOS. Nhân viên Hội Chữ thập đỏ có thể phản hồi Còn máu / Hết máu hoặc xuất kho FEFO ngay.'
          : 'Đã phát lệnh SOS tới Hội Chữ thập đỏ. Nếu sau 2 phút chưa có phản hồi, hệ thống tự gửi email khẩn tới Lãnh đạo.',
      );
      setPatientCaseId('');
      await onRefresh();
      if (isAdmin) onCreated(response.data.emergency);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Phát lệnh SOS thất bại');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRespondStock = async (
    item: EmergencyRequestRecord,
    stockStatus: EmergencyStockResponse,
  ) => {
    setRespondError(null);
    setRespondNotice(null);
    setRespondingId(item.id);
    const note = (noteById[item.id] ?? '').trim();
    try {
      await apiRequest(`/api/v1/hospital/emergency/${item.id}/respond`, {
        method: 'POST',
        body: {
          stockStatus,
          note: note || undefined,
        },
      });
      setRespondNotice(
        stockStatus === 'CON_MAU'
          ? `Đã phản hồi CÒN MÁU về cho ${item.tenBenhVien || 'Bệnh viện'} (Mã BA ${item.maBenhAn}).`
          : `Đã phản hồi HẾT MÁU về cho ${item.tenBenhVien || 'Bệnh viện'} (Mã BA ${item.maBenhAn}).`,
      );
      setNoteById((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await onRefresh();
    } catch (err) {
      setRespondError(
        err instanceof ApiClientError ? err.message : 'Gửi phản hồi tình trạng máu thất bại',
      );
    } finally {
      setRespondingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {canCreateSos && (
        <Card id="hospital-sos-section" className="border-rose-200 p-5">
          <h2 className="mb-1 flex items-center gap-2 font-bold text-rose-700">
            <AlertCircle className="h-5 w-5" />
            Phát lệnh Báo động đỏ (SOS)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            {isAdmin
              ? 'Chọn bệnh viện cần hỗ trợ. Nếu sau 2 phút chưa phản hồi, hệ thống tự động gửi email khẩn thẳng tới Lãnh đạo.'
              : 'Lệnh SOS gửi ngay tới Hội Chữ thập đỏ để báo còn máu hay hết máu. Nếu quá 2 phút chưa phản hồi, hệ thống tự gửi email khẩn cho Lãnh đạo.'}
          </p>

          {error && <div className="mb-3"><Alert tone="error" message={error} /></div>}
          {notice && <div className="mb-3"><Alert tone="success" message={notice} /></div>}

          <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            {isAdmin && (
              <label className="text-xs font-medium text-slate-700 sm:col-span-2 xl:col-span-2">
                Bệnh viện cần hỗ trợ
                <select
                  required
                  value={hospitalId}
                  onChange={(event) => setHospitalId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Chọn bệnh viện</option>
                  {hospitals.map((hospital) => (
                    <option key={hospital.id} value={hospital.id}>
                      {hospital.tenBenhVien}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-xs font-medium text-slate-700">
              Nhóm máu
              <select
                value={bloodType}
                onChange={(event) => setBloodType(event.target.value as BloodType)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="AB">AB</option>
                <option value="O">O</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Rh
              <select
                value={rhFactor}
                onChange={(event) => setRhFactor(event.target.value as RhFactor)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="+">Rh+</option>
                <option value="-">Rh-</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700">
              Số túi cần
              <input
                type="number"
                min={1}
                max={50}
                required
                value={units}
                onChange={(event) => setUnits(Number(event.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-medium text-slate-700">
              Mức độ khẩn
              <select
                value={urgency}
                onChange={(event) => setUrgency(event.target.value as 'NGUY_CAP' | 'RAT_KHAN')}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="NGUY_CAP">NGUY CẤP</option>
                <option value="RAT_KHAN">RẤT KHẨN</option>
              </select>
            </label>
            <label className="text-xs font-medium text-slate-700 sm:col-span-2 xl:col-span-2">
              Mã hồ sơ bệnh nhân
              <input
                type="text"
                required
                value={patientCaseId}
                onChange={(event) => setPatientCaseId(event.target.value)}
                placeholder="BN-CC-2026-009"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex items-end sm:col-span-2 xl:col-span-2">
              <button
                type="submit"
                disabled={isSubmitting || (isAdmin && hospitals.length === 0)}
                className="w-full rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Đang phát lệnh...' : 'Phát lệnh SOS ngay'}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Danh sách tin SOS & Phản hồi Còn máu / Hết máu */}
      <Card id="hospital-sos-list" className="border-rose-200/80 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              Theo dõi tin SOS &amp; Phản hồi kho máu
              {counts.unreadResponses > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-extrabold text-white shadow-xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-ping" />
                  {counts.unreadResponses} phản hồi mới
                </span>
              )}
              {counts.pending > 0 && (
                <span className="rounded-full bg-amber-500 px-2 py-0.5 text-xs font-extrabold text-white">
                  {counts.pending} chờ phản hồi
                </span>
              )}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {canRespondSos
                ? 'Nhân viên Hội Chữ thập đỏ phản hồi Còn máu hoặc Hết máu về ngay cho bệnh viện. Nếu quá 2 phút chưa phản hồi, hệ thống tự gửi email cho Lãnh đạo.'
                : 'Cập nhật tức thời phản hồi Còn máu / Hết máu từ Hội Chữ thập đỏ cho từng lệnh SOS.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới SOS
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2.5">
          {(
            [
              { key: 'ALL', label: `Tất cả (${emergencies.length})` },
              { key: 'PENDING', label: `Chờ phản hồi (${counts.pending})` },
              { key: 'CON_MAU', label: `Còn máu (${counts.conMau})` },
              { key: 'HET_MAU', label: `Hết máu (${counts.hetMau})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setFilterTab(tab.key);
                setSosPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                filterTab === tab.key
                  ? tab.key === 'CON_MAU'
                    ? 'bg-emerald-600 text-white'
                    : tab.key === 'HET_MAU'
                      ? 'bg-rose-600 text-white'
                      : tab.key === 'PENDING'
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {respondError && <div className="mb-3"><Alert tone="error" message={respondError} /></div>}
        {respondNotice && <div className="mb-3"><Alert tone="success" message={respondNotice} /></div>}

        {filteredEmergencies.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center text-sm text-slate-500">
            Chưa có lệnh SOS nào trong mục này.
          </div>
        ) : (
          <div className="space-y-3">
            {paginatedEmergencies.map((item) => {
              const groupKey = `${item.nhomMauCan}${item.rhFactor}`;
              const stockAvailable = stockCountByGroup.get(groupKey) ?? 0;
              const createdDate = parseServerDate(item.createdAt);
              const elapsedMs = createdDate ? Math.max(0, nowMs - createdDate.getTime()) : 0;
              const remainingMs = Math.max(0, LEADER_ESCALATION_MS - elapsedMs);
              const isClosed =
                item.trangThaiXuLy === 'COMPLETED' || item.trangThaiXuLy === 'CANCELLED';
              const isUpdated = Boolean(item.phanHoiKhoMau) || item.trangThaiXuLy !== 'PENDING';
              const isUnreadResponse = isUnreadForCurrentUser(item);
              const isSeenByHospital = isHospitalStaff && isUpdated && !isUnreadResponse;
              const shouldDimCard = isHospitalStaff ? isSeenByHospital : isUpdated;
              const isBusy = respondingId === item.id;

              const cardStyleClass = shouldDimCard
                ? 'border-slate-200 bg-slate-50/75 opacity-55 grayscale-[30%] hover:opacity-90 hover:grayscale-0'
                : isUnreadResponse
                  ? item.phanHoiKhoMau === 'CON_MAU'
                    ? 'border-2 border-emerald-400 bg-white shadow-sm ring-2 ring-emerald-100 cursor-pointer'
                    : 'border-2 border-rose-400 bg-white shadow-sm ring-2 ring-rose-100 cursor-pointer'
                  : 'border-rose-300 bg-rose-50/45 shadow-xs';

              return (
                <div
                  key={item.id}
                  onClick={isUnreadResponse ? () => handleMarkCardSeen(item) : undefined}
                  role={isUnreadResponse ? 'button' : undefined}
                  tabIndex={isUnreadResponse ? 0 : undefined}
                  onKeyDown={
                    isUnreadResponse
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            handleMarkCardSeen(item);
                          }
                        }
                      : undefined
                  }
                  className={`rounded-xl border p-4 transition-all ${cardStyleClass}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">
                          {item.tenBenhVien || 'Bệnh viện đối tác'}
                        </span>
                        <Badge tone={item.mucDoKhan === 'NGUY_CAP' ? 'red' : 'amber'}>
                          {item.mucDoKhan === 'NGUY_CAP' ? 'NGUY CẤP' : 'RẤT KHẨN'}
                        </Badge>
                        <BloodGroupPill group={item.nhomMauCan} rh={item.rhFactor} />
                        <span className="text-sm font-black text-rose-700">
                          {item.soLuongTui} túi
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span>
                          Mã bệnh án:{' '}
                          <strong className="font-mono text-slate-900">{item.maBenhAn}</strong>
                        </span>
                        <span>·</span>
                        <span>Phát lệnh lúc: {formatDateTimeVi(item.createdAt)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isUnreadResponse && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            handleMarkCardSeen(item);
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-xs hover:bg-sky-700 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" />
                          Mới · Bấm đã xem
                        </button>
                      )}
                      {item.trangThaiXuLy === 'DISPATCHED' && (
                        <Badge tone="emerald">Đã xuất xe 115</Badge>
                      )}
                      {item.trangThaiXuLy === 'COMPLETED' && (
                        <Badge tone="emerald">Hoàn tất</Badge>
                      )}
                      {item.phanHoiKhoMau === 'CON_MAU' && (
                        <Badge tone="emerald">Hội CTĐ báo: CÒN MÁU</Badge>
                      )}
                      {item.phanHoiKhoMau === 'HET_MAU' && (
                        <Badge tone="red">Hội CTĐ báo: HẾT MÁU</Badge>
                      )}
                      {item.trangThaiXuLy === 'PENDING' && !item.phanHoiKhoMau && (
                        <Badge tone="amber">Chờ phản hồi</Badge>
                      )}
                    </div>
                  </div>

                  {/* Kết quả phản hồi từ Hội Chữ thập đỏ hoặc trạng thái đếm ngược 2 phút báo Lãnh đạo */}
                  {item.phanHoiKhoMau === 'CON_MAU' ? (
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-950">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                          Hội Chữ thập đỏ phản hồi: CÒN MÁU — Sẵn sàng điều phối cho bệnh viện
                        </span>
                        {item.thoiGianPhanHoi && (
                          <span className="text-[11px] text-emerald-800/80">
                            {formatDateTimeVi(item.thoiGianPhanHoi)}
                            {item.nguoiPhanHoiEmail ? ` · ${item.nguoiPhanHoiEmail}` : ''}
                          </span>
                        )}
                      </div>
                      {item.ghiChuPhanHoi && (
                        <p className="mt-1 text-xs text-emerald-900">
                          Ghi chú: <strong>{item.ghiChuPhanHoi}</strong>
                        </p>
                      )}
                    </div>
                  ) : item.phanHoiKhoMau === 'HET_MAU' ? (
                    <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs text-rose-950">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-extrabold text-rose-800">
                          <XCircle className="h-4 w-4 text-rose-600" />
                          Hội Chữ thập đỏ phản hồi: HẾT MÁU nhóm {groupKey} tại kho trung tâm
                        </span>
                        {item.thoiGianPhanHoi && (
                          <span className="text-[11px] text-rose-800/80">
                            {formatDateTimeVi(item.thoiGianPhanHoi)}
                            {item.nguoiPhanHoiEmail ? ` · ${item.nguoiPhanHoiEmail}` : ''}
                          </span>
                        )}
                      </div>
                      {item.ghiChuPhanHoi && (
                        <p className="mt-1 text-xs text-rose-900">
                          Ghi chú: <strong>{item.ghiChuPhanHoi}</strong>
                        </p>
                      )}
                      {item.rhFactor === '-' && (isHospitalStaff || isAdmin) && (
                        <div className="mt-2">
                          <Link
                            to="/app/vault"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-800"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Mở Két máu hiếm tìm người hiến {groupKey}
                          </Link>
                        </div>
                      )}
                    </div>
                  ) : item.trangThaiXuLy === 'PENDING' ? (
                    <div
                      className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                        item.thoiGianBaoLanhDao
                          ? 'border-red-300 bg-red-100/70 text-red-900'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      {item.thoiGianBaoLanhDao ? (
                        <span className="inline-flex items-center gap-1.5 font-bold">
                          <MailWarning className="h-4 w-4 shrink-0 text-red-700" />
                          Quá 2 phút chưa phản hồi — Hệ thống đã gửi email khẩn thẳng tới Lãnh đạo lúc{' '}
                          {formatTimeVi(item.thoiGianBaoLanhDao)}.
                        </span>
                      ) : remainingMs > 0 ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold">
                          <Clock className="h-4 w-4 shrink-0 text-amber-700" />
                          Đang chờ Hội Chữ thập đỏ phản hồi. Nếu không phản hồi sẽ tự gửi email cho Lãnh đạo sau{' '}
                          <strong className="font-mono text-rose-700">
                            {formatCountdown(remainingMs)}
                          </strong>
                          .
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-bold text-rose-800">
                          <MailWarning className="h-4 w-4 shrink-0 text-rose-700" />
                          Đã quá 2 phút chưa phản hồi — Hệ thống đang kích hoạt gửi email khẩn tới Lãnh đạo...
                        </span>
                      )}
                    </div>
                  ) : null}

                  {/* Khu vực phản hồi dành cho Nhân viên Hội Chữ thập đỏ & Admin */}
                  {canRespondSos && !isClosed && (
                    <div className="mt-3 space-y-2 border-t border-slate-200/80 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            stockAvailable >= item.soLuongTui
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          Kho trung tâm hiện có:{' '}
                          <strong>
                            {stockAvailable} túi {groupKey}
                          </strong>{' '}
                          {stockAvailable >= item.soLuongTui
                            ? '(Đủ điều phối)'
                            : stockAvailable === 0
                              ? '(Đang hết trong kho)'
                              : `(Thiếu ${item.soLuongTui - stockAvailable} túi)`}
                        </span>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={noteById[item.id] ?? ''}
                          onChange={(event) =>
                            setNoteById((prev) => ({
                              ...prev,
                              [item.id]: event.target.value,
                            }))
                          }
                          maxLength={500}
                          placeholder="Ghi chú phản hồi cho bệnh viện (tùy chọn, VD: Kho còn đủ, đang xuất xe 115...)"
                          className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRespondStock(item, 'CON_MAU')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {item.phanHoiKhoMau === 'CON_MAU' ? 'Cập nhật: Còn máu' : 'Báo Còn máu'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRespondStock(item, 'HET_MAU')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            {item.phanHoiKhoMau === 'HET_MAU' ? 'Cập nhật: Hết máu' : 'Báo Hết máu'}
                          </button>
                          {onPrepareDispatch && item.trangThaiXuLy !== 'DISPATCHED' && (
                            <button
                              type="button"
                              onClick={() => onPrepareDispatch(item)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 cursor-pointer"
                            >
                              <Truck className="h-3.5 w-3.5 text-sky-600" />
                              Điền form FEFO
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <PaginationControls
          page={sosPage}
          totalPages={totalPages}
          total={filteredEmergencies.length}
          pageSize={SOS_PAGE_SIZE}
          onPageChange={setSosPage}
          itemLabel="lệnh SOS"
        />
      </Card>
    </div>
  );
}
