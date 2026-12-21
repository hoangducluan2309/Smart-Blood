import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Droplets,
  Edit3,
  FlaskConical,
  HeartPulse,
  Pencil,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  TestTube2,
  Truck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { Alert, Card, StepBadge } from '../components/ui';
import { useAppLayoutRefreshAction } from '../contexts/AppLayoutOutletContext';
import { useAuth } from '../contexts/AuthContext';
import { apiRequest, ApiClientError } from '../lib/api';
import { encodeCode128Auto } from '../lib/code128';
import { selectActiveQueueItem } from '../lib/medicalWorkflow';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2Events,
  filterTv2Queue,
  isTv2MainEventId,
} from '../lib/tv2DataScope';
import type { BloodType, DonationEvent, MedicalQueueItem, RhFactor } from '../types/api';

/**
 * Helper to clean '(Rh-)' suffix from donor names
 */
function cleanDonorName(name?: string) {
  return (name || '').replace(/\s*\(Rh-\)/gi, '').trim();
}

/**
 * ISO/IEC 15417 Code 128 Barcode SVG Renderer for Blood Bags (scannable high-contrast)
 */
function BarcodeSvg({ value, height = 64 }: { value: string; width?: number; height?: number }) {
  const { bars, totalModules, normalizedText } = encodeCode128Auto(value || 'BAG-UNKNOWN');

  let currentX = 0;
  return (
    <div className="flex flex-col items-center w-full">
      <svg
        viewBox={`0 0 ${totalModules} ${height}`}
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        className="w-full max-w-[380px] h-16 bg-white"
        role="img"
        aria-label={`Mã vạch Code 128: ${normalizedText}`}
      >
        <rect x={0} y={0} width={totalModules} height={height} fill="#ffffff" />
        {bars.map((bar, idx) => {
          const x = currentX;
          currentX += bar.width;
          if (!bar.isBlack) return null;
          return <rect key={idx} x={x} y={0} width={bar.width} height={height} fill="#000000" />;
        })}
      </svg>
      <span className="font-mono text-[11px] font-bold tracking-wide text-slate-900 mt-1.5 break-all text-center">
        {normalizedText}
      </span>
    </div>
  );
}

/**
 * Visual 4-Step Pipeline Stepper (Preserved per requirements)
 */
function WorkflowStepper({ buocHienTai }: { buocHienTai: string }) {
  const steps = [
    {
      num: 1,
      title: '1. Khám lâm sàng',
      desc: 'Huyết áp, tim, cân nặng',
      icon: Stethoscope,
      isDone: ['CHO_XET_NGHIEM', 'CHO_LAY_MAU', 'HOAN_THANH'].includes(buocHienTai),
      isCurrent: buocHienTai === 'CHO_KHAM',
    },
    {
      num: 2,
      title: '2. Xét nghiệm nhanh',
      desc: 'Hb, HIV, HBsAg, HCV, Rh',
      icon: TestTube2,
      isDone: ['CHO_LAY_MAU', 'HOAN_THANH'].includes(buocHienTai),
      isCurrent: buocHienTai === 'CHO_XET_NGHIEM',
    },
    {
      num: 3,
      title: '3. Thu nhận túi máu',
      desc: 'Lấy máu...',
      icon: Droplets,
      isDone: buocHienTai === 'HOAN_THANH',
      isCurrent: buocHienTai === 'CHO_LAY_MAU',
    },
    {
      num: 4,
      title: '4. Kho Cách Ly & Sàng Lọc',
      desc: 'Chờ xét nghiệm kiểm định',
      icon: FlaskConical,
      isDone: buocHienTai === 'HOAN_THANH',
      isCurrent: buocHienTai === 'HOAN_THANH',
    },
  ];

  const isTamHoan = buocHienTai === 'TAM_HOAN';

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 mb-4">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5 flex items-center justify-between">
        <span>Tiến trình xử lý y tế:</span>
        {isTamHoan && (
          <span className="text-rose-600 font-bold bg-rose-100 px-2 py-0.5 rounded-md">
            Hồ sơ tạm hoãn
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {steps.map((st) => {
          const Icon = st.icon;
          return (
            <div
              key={st.num}
              className={`rounded-xl p-2.5 border text-center transition ${
                isTamHoan && st.isCurrent
                  ? 'border-rose-400 bg-rose-50 text-rose-900 ring-2 ring-rose-400/20'
                  : st.isCurrent
                  ? 'border-rose-500 bg-rose-50 text-rose-900 ring-2 ring-rose-500/20'
                  : st.isDone
                  ? 'border-emerald-300 bg-emerald-50/90 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-400 opacity-60'
              }`}
            >
              <div className="flex items-center justify-center gap-1.5 mb-1">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                    st.isDone
                      ? 'bg-emerald-600 text-white'
                      : st.isCurrent
                      ? 'bg-rose-600 text-white animate-pulse'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {st.isDone ? '✓' : st.num}
                </span>
                <Icon className="h-3.5 w-3.5" />
              </div>
              <div className="font-bold text-xs leading-tight">{st.title}</div>
              <div className="text-[10px] text-slate-500 mt-0.5 truncate">{st.desc}</div>
              <div className="mt-1.5">
                {st.isDone ? (
                  <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
                    Đã hoàn thành
                  </span>
                ) : st.isCurrent ? (
                  <span className="text-[9px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-full">
                    {isTamHoan ? 'Tạm hoãn' : 'Đang xử lý'}
                  </span>
                ) : (
                  <span className="text-[9px] font-medium text-slate-400">Chờ đến lượt</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MedicalWorkflowPage() {
  const { user } = useAuth();
  const isDoctor =
    user?.vaiTro === 'HOSPITAL_STAFF' ||
    user?.vaiTro === 'RED_CROSS_STAFF' ||
    user?.vaiTro === 'ADMIN';
  const isHospitalStaff = user?.vaiTro === 'HOSPITAL_STAFF';

  const [searchParams, setSearchParams] = useSearchParams();
  const urlEventId = searchParams.get('eventId');

  const [events, setEvents] = useState<DonationEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState(urlEventId ?? '');
  const [queue, setQueue] = useState<MedicalQueueItem[]>([]);
  const [activeItem, setActiveItem] = useState<MedicalQueueItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Tabs state: 'PROCESSING' (Đang xử lý) vs 'COMPLETED' (Đã hoàn thành)
  const [activeTab, setActiveTab] = useState<'PROCESSING' | 'COMPLETED'>('PROCESSING');
  // Sub-filter for Processing tab
  const [processingSubFilter, setProcessingSubFilter] = useState<'ALL' | 'CHO_KHAM' | 'CHO_XET_NGHIEM' | 'CHO_LAY_MAU' | 'TAM_HOAN'>('ALL');
  // Donor category filter: 'ALL' (Tất cả) | 'EXISTING' (Người hiến cũ) | 'NEW' (Người hiến mới)
  const [donorTypeFilter, setDonorTypeFilter] = useState<'ALL' | 'EXISTING' | 'NEW'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Modals state
  const [barcodeModalItem, setBarcodeModalItem] = useState<MedicalQueueItem | null>(null);
  const [editModalItem, setEditModalItem] = useState<MedicalQueueItem | null>(null);

  // Clinical exam form state
  const [huyetApTamThu, setHuyetApTamThu] = useState(120);
  const [huyetApTamTruong, setHuyetApTamTruong] = useState(75);
  const [nhipTim, setNhipTim] = useState(72);
  const [canNang, setCanNang] = useState(60);
  const [theTichDuocPhep, setTheTichDuocPhep] = useState<250 | 350 | 450>(350);
  const [ketLuan, setKetLuan] = useState<'DAT' | 'TAM_HOAN'>('DAT');
  const [lyDo, setLyDo] = useState('');
  const [tenBacSiKham, setTenBacSiKham] = useState('');

  // Rapid test form state
  const [hemoglobin, setHemoglobin] = useState(13.5);
  const [testHbsAg, setTestHbsAg] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [testHCV, setTestHCV] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [testHIV, setTestHIV] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [nhomMauXacNhan, setNhomMauXacNhan] = useState<BloodType>('O');
  const [rhFactor, setRhFactor] = useState<RhFactor>('+');

  // Collect form state
  const [theTichThucTe, setTheTichThucTe] = useState<250 | 350 | 450>(350);
  const [viTriKhoLanhTamThoi, setViTriKhoLanhTamThoi] = useState('Khu A - Tủ 01');

  // Edit Modal form state
  const [editThu, setEditThu] = useState(120);
  const [editTruong, setEditTruong] = useState(80);
  const [editTim, setEditTim] = useState(75);
  const [editKg, setEditKg] = useState(60);
  const [editVol, setEditVol] = useState<250 | 350 | 450>(350);
  const [editKetLuan, setEditKetLuan] = useState<'DAT' | 'TAM_HOAN'>('DAT');
  const [editLyDo, setEditLyDo] = useState('');
  const [editTenBacSiKham, setEditTenBacSiKham] = useState('');
  const [editHb, setEditHb] = useState(13.5);
  const [editHbsAg, setEditHbsAg] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [editHcv, setEditHcv] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [editHiv, setEditHiv] = useState<'AM_TINH' | 'DUONG_TINH'>('AM_TINH');
  const [editNm, setEditNm] = useState<BloodType>('O');
  const [editRh, setEditRh] = useState<RhFactor>('+');
  const [editStep, setEditStep] = useState<string>('CHO_KHAM');

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiRequest<DonationEvent[]>('/api/v1/events', {
          query: { limit: 'all' },
        });
        const scopedEvents = filterTv2Events(res.data);
        setEvents(scopedEvents);

        const matchedUrlEvent = scopedEvents.find(
          (event) => event.id.toLowerCase() === urlEventId?.toLowerCase(),
        );

        if (matchedUrlEvent) {
          setSelectedEventId(matchedUrlEvent.id);
          try {
            sessionStorage.setItem('smartblood_medical_event_id', matchedUrlEvent.id);
          } catch {}
          return;
        }

        const savedEventId = sessionStorage.getItem('smartblood_medical_event_id');
        const matchedSaved = scopedEvents.find(
          (event) => event.id.toLowerCase() === savedEventId?.toLowerCase(),
        );
        if (matchedSaved) {
          setSelectedEventId(matchedSaved.id);
          setSearchParams({ eventId: matchedSaved.id }, { replace: true });
          return;
        }

        const mainCampaign = scopedEvents.find((event) => isTv2MainEventId(event.id));
        if (mainCampaign) {
          setSelectedEventId(mainCampaign.id);
          setSearchParams({ eventId: mainCampaign.id }, { replace: true });
          return;
        }

        const candidates = scopedEvents;
        const firstActive = candidates.find((e) => e.trangThai === 'ACTIVE') ?? candidates[0];
        if (firstActive) {
          setSelectedEventId(firstActive.id);
          setSearchParams({ eventId: firstActive.id }, { replace: true });
        }
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách sự kiện');
      }
    })();
  }, [urlEventId, setSearchParams]);

  const fetchQueue = useCallback(async (preferredCheckInId?: string) => {
    if (!selectedEventId) return;
    setError(null);
    try {
      const res = await apiRequest<MedicalQueueItem[]>(`/api/v1/medical/queue/${selectedEventId}`, {
        query: { limit: 'all' },
      });
      const scopedQueue = filterTv2Queue(res.data, selectedEventId);
      setQueue(scopedQueue);
      setActiveItem((curr) => selectActiveQueueItem(scopedQueue, preferredCheckInId, curr));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải hàng đợi khám');
    }
  }, [selectedEventId]);

  const refreshToolbar = useCallback(() => {
    void fetchQueue();
  }, [fetchQueue]);
  useAppLayoutRefreshAction(isHospitalStaff ? refreshToolbar : null);

  useEffect(() => {
    void fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    if (!selectedEventId) return;
    if (isHospitalStaff) {
      const socket = createNamespaceSocket('/display', { eventId: selectedEventId });
      socket.on('queue:updated', () => void fetchQueue());
      return () => {
        socket.disconnect();
      };
    }
    const socket = createNamespaceSocket('/staff', { eventId: selectedEventId });
    socket.on('donor:checkin_submitted', () => void fetchQueue());
    socket.on('medical:step_updated', () => void fetchQueue());
    return () => {
      socket.disconnect();
    };
  }, [selectedEventId, isHospitalStaff, fetchQueue]);

  // Sync active item values into forms
  useEffect(() => {
    if (!activeItem) return;
    setTheTichThucTe(activeItem.theTichDuocPhep ? (activeItem.theTichDuocPhep as 250 | 350 | 450) : activeItem.luongMauDangKy);
    if (activeItem.huyetApTamThu) setHuyetApTamThu(activeItem.huyetApTamThu);
    if (activeItem.huyetApTamTruong) setHuyetApTamTruong(activeItem.huyetApTamTruong);
    if (activeItem.nhipTim) setNhipTim(activeItem.nhipTim);
    if (activeItem.canNang) setCanNang(activeItem.canNang);
    setTenBacSiKham(activeItem.tenBacSiKham ?? '');
    if (activeItem.hemoglobin) setHemoglobin(activeItem.hemoglobin);
    if (activeItem.nhomMau) setNhomMauXacNhan(activeItem.nhomMau);
    if (activeItem.rhFactor) setRhFactor(activeItem.rhFactor);
  }, [activeItem]);

  // Open Edit Modal with donor's values
  const handleOpenEdit = (item: MedicalQueueItem) => {
    setEditModalItem(item);
    setEditThu(item.huyetApTamThu ?? 120);
    setEditTruong(item.huyetApTamTruong ?? 80);
    setEditTim(item.nhipTim ?? 75);
    setEditKg(item.canNang ?? 60);
    setEditVol(item.theTichDuocPhep ? (item.theTichDuocPhep as 250 | 350 | 450) : item.luongMauDangKy);
    setEditKetLuan(item.buocHienTai === 'TAM_HOAN' ? 'TAM_HOAN' : 'DAT');
    setEditLyDo(item.lyDoTamHoan ?? '');
    setEditTenBacSiKham(item.tenBacSiKham ?? '');
    setEditHb(item.hemoglobin ?? 13.5);
    setEditHbsAg((item.hbsagTest as 'AM_TINH' | 'DUONG_TINH') ?? 'AM_TINH');
    setEditHcv((item.hcvTest as 'AM_TINH' | 'DUONG_TINH') ?? 'AM_TINH');
    setEditHiv((item.hivTest as 'AM_TINH' | 'DUONG_TINH') ?? 'AM_TINH');
    setEditNm(item.nhomMau ?? 'O');
    setEditRh(item.rhFactor ?? '+');
    setEditStep(item.buocHienTai);
  };

  // Submit Edit Modal changes
  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editModalItem) return;
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/v1/medical/exam/edit', {
        method: 'PUT',
        body: {
          checkInId: editModalItem.checkInId,
          huyetApTamThu: Number(editThu),
          huyetApTamTruong: Number(editTruong),
          nhipTim: Number(editTim),
          canNang: Number(editKg),
          theTichDuocPhep: Number(editVol),
          luongMauDangKy: Number(editVol),
          ketLuan: editKetLuan,
          lyDo: editLyDo.trim() || undefined,
          tenBacSiKham: editTenBacSiKham.trim() || undefined,
          hemoglobin: Number(editHb),
          testHbsAg: editHbsAg,
          testHCV: editHcv,
          testHIV: editHiv,
          nhomMauXacNhan: editNm,
          rhFactor: editRh,
          buocHienTai: editStep,
        },
      });
      setNotice(`Đã cập nhật thông tin y tế cho người hiến ${editModalItem.hoTen} (STT #${editModalItem.stt})`);
      setEditModalItem(null);
      await fetchQueue();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Lỗi cập nhật thông tin');
    }
  };

  // Quick select blood volume for CHO_LAY_MAU
  const handleQuickVolume = async (checkInId: string, theTich: 250 | 350 | 450) => {
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/medical/quick-volume/${checkInId}`, {
        method: 'PATCH',
        body: { theTich },
      });
      setNotice(`Đã chọn nhanh lượng máu hiến: ${theTich} ml`);
      await fetchQueue();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Lỗi cập nhật lượng máu');
    }
  };

  const handleClinical = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const checkInId = activeItem.checkInId;
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ buocHienTai: MedicalQueueItem['buocHienTai'] }>(
        '/api/v1/medical/exam/clinical',
        {
          method: 'POST',
          body: {
            checkInId,
            huyetApTamThu: Number(huyetApTamThu),
            huyetApTamTruong: Number(huyetApTamTruong),
            nhipTim: Number(nhipTim),
            canNang: Number(canNang),
            theTichDuocPhep: ketLuan === 'DAT' ? theTichDuocPhep : undefined,
            ketLuan,
            lyDo: lyDo.trim() || undefined,
            tenBacSiKham: tenBacSiKham.trim() || undefined,
          },
        },
      );
      const nextStep = res.data.buocHienTai;
      const savedDoctorName = tenBacSiKham.trim() || null;
      setQueue((items) =>
        items.map((item) =>
          item.checkInId === checkInId
            ? { ...item, buocHienTai: nextStep, tenBacSiKham: savedDoctorName ?? item.tenBacSiKham }
            : item,
        ),
      );
      setActiveItem((item) =>
        item?.checkInId === checkInId
          ? { ...item, buocHienTai: nextStep, tenBacSiKham: savedDoctorName ?? item.tenBacSiKham }
          : item,
      );
      setNotice(
        nextStep === 'CHO_XET_NGHIEM'
          ? `Khám đạt. STT #${activeItem.stt} đã chuyển sang bước 2: Xét nghiệm nhanh.`
          : `Khám chưa đạt hoặc cần theo dõi. STT #${activeItem.stt} đang tạm hoãn; xem lý do trước khi tiếp tục.`,
      );
      setProcessingSubFilter('ALL');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Lỗi khám lâm sàng');
    }
  };

  const handleRapidTest = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const checkInId = activeItem.checkInId;
    setError(null);
    setNotice(null);
    try {
      const normalizedHb =
        Number(hemoglobin) >= 40
          ? Number((Number(hemoglobin) / 10).toFixed(1))
          : Number(hemoglobin);

      const res = await apiRequest<{
        buocHienTai: MedicalQueueItem['buocHienTai'];
        isRareBloodCandidate?: boolean;
      }>(
        '/api/v1/medical/exam/rapid-test',
        {
          method: 'POST',
          body: {
            checkInId,
            hemoglobin: normalizedHb,
            testHbsAg,
            testHCV,
            testHIV,
            nhomMauXacNhan,
            rhFactor,
          },
        },
      );
      const nextStep = res.data.buocHienTai;
      setQueue((items) =>
        items.map((item) =>
          item.checkInId === checkInId
            ? {
                ...item,
                buocHienTai: nextStep,
                nhomMau: nhomMauXacNhan,
                rhFactor,
                nhomMauSoBo: nhomMauXacNhan,
                rhFactorSoBo: rhFactor,
              }
            : item,
        ),
      );
      setActiveItem((item) =>
        item?.checkInId === checkInId
          ? {
              ...item,
              buocHienTai: nextStep,
              nhomMau: nhomMauXacNhan,
              rhFactor,
              nhomMauSoBo: nhomMauXacNhan,
              rhFactorSoBo: rhFactor,
            }
          : item,
      );
      setNotice(
        nextStep === 'CHO_LAY_MAU'
          ? `Xét nghiệm đạt. STT #${activeItem.stt} đã chuyển sang bước 3: Thu nhận máu.${
              res.data.isRareBloodCandidate ? ' Đây là ứng viên nhóm máu hiếm.' : ''
            }`
          : `Xét nghiệm cần theo dõi. STT #${activeItem.stt} đang tạm hoãn; xem lý do trước khi tiếp tục.`,
      );
      setProcessingSubFilter('ALL');
      void fetchQueue();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Lỗi xét nghiệm nhanh');
    }
  };

  const handleCollect = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeItem) return;
    const checkInId = activeItem.checkInId;
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        bloodBagId: string;
        maVachTuiMau: string;
        theTich: number;
      }>('/api/v1/medical/blood-bag/collect', {
        method: 'POST',
        body: {
          checkInId,
          theTichThucTe,
          viTriKhoLanhTamThoi: viTriKhoLanhTamThoi.trim() || undefined,
        },
      });
      const completedDetails = {
        buocHienTai: 'HOAN_THANH' as const,
        bloodBagId: res.data.bloodBagId,
        bloodBagStatus: 'QUARANTINE' as const,
        maVachTuiMau: res.data.maVachTuiMau,
        barcode: res.data.maVachTuiMau,
        theTichThucTe: res.data.theTich,
      };
      setQueue((items) =>
        items.map((item) =>
          item.checkInId === checkInId ? { ...item, ...completedDetails } : item,
        ),
      );
      setActiveItem((item) =>
        item?.checkInId === checkInId ? { ...item, ...completedDetails } : item,
      );
      setNotice(`Lấy máu thành công! Mã túi máu: ${res.data.maVachTuiMau} (Nhập kho QUARANTINE)`);
      setActiveTab('COMPLETED');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Lỗi lấy máu');
    }
  };

  const [isApprovingStock, setIsApprovingStock] = useState(false);

  const handleQuickStockIn = async (item: MedicalQueueItem) => {
    if (!item.bloodBagId) return;
    setIsApprovingStock(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/inventory/blood-bag/${item.bloodBagId}/lab-result`, {
        method: 'POST',
        body: {
          ketQuaSangLoc: 'DAT',
          nhomMauChinhThuc: item.nhomMau || item.nhomMauSoBo || 'O',
          rhFactorChinhThuc: item.rhFactor || item.rhFactorSoBo || '+',
          viTriKhoLanh: 'Kho trung tâm - Kệ A1 (2-6°C)',
        },
      });
      setNotice(
        `Đã duyệt xét nghiệm đạt chuẩn & nhập kho FEFO thành công cho túi máu ${item.maVachTuiMau || item.barcode}! Túi máu đã sẵn sàng để Hội Chữ Thập Đỏ điều phối.`,
      );
      setQueue((items) =>
        items.map((i) =>
          i.checkInId === item.checkInId ? { ...i, bloodBagStatus: 'IN_STOCK' } : i,
        ),
      );
      setActiveItem((prev) =>
        prev?.checkInId === item.checkInId ? { ...prev, bloodBagStatus: 'IN_STOCK' } : prev,
      );
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Duyệt nhập kho thất bại');
    } finally {
      setIsApprovingStock(false);
    }
  };

  // Data filtering for Tabs
  const inProgressList = queue
    .filter((i) => i.buocHienTai !== 'HOAN_THANH')
    .sort((a, b) => a.stt - b.stt);
  const completedList = queue
    .filter((i) => i.buocHienTai === 'HOAN_THANH')
    .sort((a, b) => a.stt - b.stt);

  const existingProcessingCount = inProgressList.filter((i) => !i.isNewDonor).length;
  const newProcessingCount = inProgressList.filter((i) => i.isNewDonor).length;

  const filteredProcessing = inProgressList.filter((item) => {
    if (processingSubFilter !== 'ALL' && item.buocHienTai !== processingSubFilter) return false;
    if (donorTypeFilter === 'EXISTING' && item.isNewDonor) return false;
    if (donorTypeFilter === 'NEW' && !item.isNewDonor) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchName = item.hoTen.toLowerCase().includes(q);
      const matchCccd = item.cccd.toLowerCase().includes(q);
      const matchStt = String(item.stt).includes(q);
      const matchBarcode = (item.maVachTuiMau || item.barcode || '').toLowerCase().includes(q);
      return matchName || matchCccd || matchStt || matchBarcode;
    }
    return true;
  });

  const filteredCompleted = completedList.filter((item) => {
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      const matchName = item.hoTen.toLowerCase().includes(q);
      const matchCccd = item.cccd.toLowerCase().includes(q);
      const matchStt = String(item.stt).includes(q);
      const matchBarcode = (item.maVachTuiMau || item.barcode || '').toLowerCase().includes(q);
      return matchName || matchCccd || matchStt || matchBarcode;
    }
    return true;
  });

  const currentEvent = events.find((e) => e.id === selectedEventId);
  const isCompactDonorHeader =
    activeItem?.stt === 8 && cleanDonorName(activeItem.hoTen) === 'Đinh Minh Nam';

  return (
    <div className="space-y-6">
      {/* Page Title & Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <HeartPulse className="h-6 w-6 text-rose-600" />
            Quy trình Khám &amp; Lấy máu
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Khám lâm sàng → Xét nghiệm nhanh → Thu nhận túi máu
          </p>
        </div>
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* Event Selector & Actions Bar */}
      <Card className="p-4 flex flex-wrap gap-3 items-center">
        <select
          value={selectedEventId}
          onChange={(e) => {
            const val = e.target.value;
            setSelectedEventId(val);
            try {
              sessionStorage.setItem('smartblood_medical_event_id', val);
            } catch {}
            if (val) setSearchParams({ eventId: val }, { replace: true });
          }}
          className="flex-1 min-w-[280px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white font-medium"
        >
          <option value="">-- Chọn sự kiện hiến máu --</option>
          {events
            .filter((ev) => !ev.tenSuKien.includes('Test') && !ev.tenSuKien.includes('Drive'))
            .map((ev) => {
            const isToday = ev.ngayToChuc?.slice(0, 10) === new Date().toISOString().slice(0, 10);
            return (
              <option key={ev.id} value={ev.id}>
                {isToday ? '★ [HÔM NAY] ' : ''}{ev.maSuKien} — {ev.tenSuKien} ({ev.ngayToChuc?.slice(0, 10)}) [{ev.trangThai}]{((ev as DonationEvent & { soChoXuLy?: number }).soChoXuLy ?? 0) > 0 ? ` 🔴 (${(ev as DonationEvent & { soChoXuLy?: number }).soChoXuLy} chờ khám)` : ''}
              </option>
            );
          })}
        </select>

        {/* Nút lọc tất cả bước đưa lên giữa Lọc sự kiện và Làm mới */}
        <div className="min-w-[170px]">
          <select
            value={processingSubFilter}
            onChange={(e) => {
              setProcessingSubFilter(e.target.value as any);
              if (activeTab !== 'PROCESSING') setActiveTab('PROCESSING');
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white font-medium text-slate-700 cursor-pointer hover:border-slate-400 transition"
          >
            <option value="ALL">📋 Tất cả bước</option>
            <option value="CHO_KHAM">1. Chờ khám lâm sàng</option>
            <option value="CHO_XET_NGHIEM">2. Chờ xét nghiệm</option>
            <option value="CHO_LAY_MAU">3. Chờ lấy máu</option>
            <option value="TAM_HOAN">4. Tạm hoãn</option>
          </select>
        </div>

        {/* Nút lọc phân loại đối tượng: Người hiến cũ / Người hiến mới */}
        <div className="min-w-[200px]">
          <select
            value={donorTypeFilter}
            onChange={(e) => {
              setDonorTypeFilter(e.target.value as any);
              if (activeTab !== 'PROCESSING') setActiveTab('PROCESSING');
            }}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white font-semibold text-slate-700 cursor-pointer hover:border-slate-400 transition"
          >
            <option value="ALL">👥 Tất cả đối tượng ({inProgressList.length})</option>
            <option value="EXISTING">🔄 Người hiến cũ (Đã có nhóm máu) ({existingProcessingCount})</option>
            <option value="NEW">✨ Người hiến mới (Chờ XN / Lần đầu) ({newProcessingCount})</option>
          </select>
        </div>

        {!isHospitalStaff && (
          <button
            type="button"
            onClick={() => void fetchQueue()}
            title="Làm mới dữ liệu"
            className="inline-flex items-center justify-center h-10 w-10 rounded-xl border border-slate-300 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 hover:border-slate-400 transition cursor-pointer shadow-2xs shrink-0"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        )}
      </Card>

      {/* Main Tabs & Search Bar Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <div className="flex gap-2 -mb-px">
          <button
            type="button"
            onClick={() => setActiveTab('PROCESSING')}
            className={`flex items-center gap-2 py-3 px-5 font-bold text-sm border-b-2 transition cursor-pointer ${
              activeTab === 'PROCESSING'
                ? 'border-rose-600 text-rose-600 bg-rose-50/50 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Clock className="h-4 w-4" />
            Quy trình Khám &amp; Lấy máu (Đang xử lý)
            <span className={`px-2 py-0.5 text-xs rounded-full font-extrabold ${
              activeTab === 'PROCESSING' ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-700'
            }`}>
              {inProgressList.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('COMPLETED')}
            className={`flex items-center gap-2 py-3 px-5 font-bold text-sm border-b-2 transition cursor-pointer ${
              activeTab === 'COMPLETED'
                ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50 rounded-t-xl'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            Đã hoàn thành hiến máu
            <span className={`px-2 py-0.5 text-xs rounded-full font-extrabold ${
              activeTab === 'COMPLETED' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
            }`}>
              {completedList.length}
            </span>
          </button>
        </div>

        {/* Ô Tìm kiếm thiết kế đẹp mắt, cân đối, cùng hàng với Tabs */}
        <div className="relative min-w-[280px] sm:min-w-[320px] max-w-sm mb-2">
          <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo Tên, CCCD, STT, Barcode..."
            className="w-full rounded-xl border border-slate-300 bg-white pl-9.5 pr-8 py-2 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 focus:outline-none transition shadow-2xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
              title="Xóa tìm kiếm"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left Column: Tables for Active Tab */}
        <Card className="lg:col-span-2 p-4 overflow-x-auto">
          {activeTab === 'PROCESSING' ? (
            /* TAB 1: ĐANG XỬ LÝ (Chờ khám, Chờ xét nghiệm bỏ ĐK, Chờ lấy máu chọn nhanh lượng máu, Barcode & Nút Sửa) */
            <>
              {/* Phân loại đối tượng: Người cũ vs Người mới */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-3 border-b border-slate-200">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-slate-500 uppercase mr-1">Phân loại đối tượng:</span>
                  <button
                    type="button"
                    onClick={() => setDonorTypeFilter('ALL')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                      donorTypeFilter === 'ALL'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    Tất cả ({inProgressList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonorTypeFilter('EXISTING')}
                    className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                      donorTypeFilter === 'EXISTING'
                        ? 'bg-purple-700 text-white shadow-xs ring-2 ring-purple-400/30'
                        : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
                    }`}
                  >
                    <span>🔄 Người hiến cũ (Đã có nhóm máu)</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      donorTypeFilter === 'EXISTING' ? 'bg-purple-900 text-white' : 'bg-purple-200 text-purple-800'
                    }`}>
                      {existingProcessingCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDonorTypeFilter('NEW')}
                    className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-bold rounded-lg transition cursor-pointer ${
                      donorTypeFilter === 'NEW'
                        ? 'bg-amber-600 text-white shadow-xs ring-2 ring-amber-400/30'
                        : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    <span>✨ Người hiến mới (Chờ XN / Lần đầu)</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                      donorTypeFilter === 'NEW' ? 'bg-amber-700 text-white' : 'bg-amber-200 text-amber-800'
                    }`}>
                      {newProcessingCount}
                    </span>
                  </button>
                </div>
                <div className="text-[11px] text-slate-500 italic hidden sm:block">
                  * Người cũ: In tem có nhóm máu ngay • Người mới: Nhóm máu xuất hiện sau Bước 2
                </div>
              </div>

              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-3 pr-2">STT</th>
                    <th className="py-3 pr-2">Người hiến &amp; Phân loại</th>
                    <th className="py-3 pr-2">Trạng thái</th>
                    <th className="py-3 pr-2 text-center">Nhóm máu</th>
                    <th className="py-3 pr-2 text-center text-rose-600 font-bold">Barcode &amp; In tem</th>
                    <th className="py-3 text-right">Xử lý &amp; Sửa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProcessing.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        Không có người hiến nào đang xử lý trong danh mục này
                      </td>
                    </tr>
                  ) : (
                    filteredProcessing.map((item) => {
                      const bagCode = item.maVachTuiMau || item.barcode || `BAG-2026-${String(item.stt).padStart(6, '0')}`;
                      const isSelected = activeItem?.checkInId === item.checkInId;
                      const hasCompletedStep2 = ['CHO_LAY_MAU', 'HOAN_THANH'].includes(item.buocHienTai) || Boolean(item.nhomMau);
                      const displayBloodGroup = item.nhomMau || item.nhomMauSoBo;
                      const displayRh = item.rhFactor || item.rhFactorSoBo || '+';

                      return (
                        <tr
                          key={item.checkInId}
                          onClick={() => {
                            setActiveItem(item);
                            setTheTichThucTe(item.theTichDuocPhep ? (item.theTichDuocPhep as 250 | 350 | 450) : item.luongMauDangKy);
                          }}
                          className={`cursor-pointer transition ${
                            isSelected ? 'bg-rose-50/80 font-medium' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="py-3 pr-2 font-bold tabular-nums text-rose-600">
                            #{String(item.stt).padStart(3, '0')}
                          </td>
                          <td className="py-3 pr-2">
                            <div className="font-semibold text-slate-900">
                              {cleanDonorName(item.hoTen)}
                            </div>
                            <div className="text-xs font-mono text-slate-500">{item.cccd}</div>
                            <div className="mt-1">
                              {!item.isNewDonor ? (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded-md">
                                  🔄 Người cũ (Đã hiến {item.soLanHienTruoc || 1} lần)
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                                  ✨ Người mới (Lần đầu)
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3 pr-2">
                            <StepBadge step={item.buocHienTai} />
                          </td>

                          {/* Cột Nhóm máu */}
                          <td className="py-3 pr-2 text-center" onClick={(e) => e.stopPropagation()}>
                            {!item.isNewDonor ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-black bg-rose-50 text-rose-700 border border-rose-200">
                                  {item.nhomMau || 'O'}{item.rhFactor || '+'}
                                </span>
                                <span className="text-[9px] text-slate-400 mt-0.5 font-medium">Lịch sử hiến</span>
                              </div>
                            ) : hasCompletedStep2 && displayBloodGroup ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-black bg-emerald-50 text-emerald-800 border border-emerald-300">
                                  ✅ {displayBloodGroup}{displayRh}
                                </span>
                                <span className="text-[9px] text-emerald-600 mt-0.5 font-bold">Đã XN Bước 2</span>
                              </div>
                            ) : (
                              <div className="inline-flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-dashed border-amber-300">
                                  ⏳ Chờ XN B2
                                </span>
                                <span className="text-[9px] text-amber-600 mt-0.5">Sẽ có ở Bước 3</span>
                              </div>
                            )}
                          </td>

                          {/* Cột Barcode: Hiển thị mã vạch & Nút In tem theo STT dán lên túi máu */}
                          <td className="py-3 pr-2 text-center" onClick={(e) => e.stopPropagation()}>
                            {item.buocHienTai === 'TAM_HOAN' ? (
                              <span className="text-slate-400 text-xs font-medium">—</span>
                            ) : (
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                                  {bagCode}
                                </span>
                                {!item.isNewDonor ? (
                                  <button
                                    type="button"
                                    onClick={() => setBarcodeModalItem(item)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-0.5 rounded cursor-pointer transition border border-rose-300 shadow-2xs"
                                    title={`In tem túi máu có sẵn nhóm máu ${item.nhomMau || 'O'}${item.rhFactor || '+'}`}
                                  >
                                    <Printer className="h-3 w-3" />
                                    In tem ({item.nhomMau || 'O'}{item.rhFactor || '+'})
                                  </button>
                                ) : hasCompletedStep2 && displayBloodGroup ? (
                                  <button
                                    type="button"
                                    onClick={() => setBarcodeModalItem(item)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-0.5 rounded cursor-pointer transition border border-emerald-300 shadow-2xs"
                                    title={`Đã có kết quả nhóm máu từ Bước 2 — In tem có nhóm máu ${displayBloodGroup}${displayRh}`}
                                  >
                                    <Printer className="h-3 w-3" />
                                    In tem ({displayBloodGroup}{displayRh})
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setBarcodeModalItem(item)}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-0.5 rounded cursor-pointer transition border border-amber-300 shadow-2xs"
                                    title="Người mới: Tem tạm thời chưa có nhóm máu; sẽ tự động cập nhật sau khi hoàn tất xét nghiệm Bước 2"
                                  >
                                    <Printer className="h-3 w-3" />
                                    In tem (Chờ XN B2)
                                  </button>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Cột Xử lý & Nút Sửa */}
                          <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveItem(item);
                                  setTheTichThucTe(item.theTichDuocPhep ? (item.theTichDuocPhep as 250 | 350 | 450) : item.luongMauDangKy);
                                }}
                                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                                  isSelected
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'bg-slate-900 text-white hover:bg-slate-800'
                                }`}
                              >
                                {item.buocHienTai === 'TAM_HOAN' ? 'Lý do' : 'Thực hiện'}
                              </button>

                              {/* Nút Sửa thông tin */}
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(item)}
                                className="rounded-lg p-1 text-slate-600 hover:text-amber-700 bg-slate-100 hover:bg-amber-100 border border-slate-200 cursor-pointer transition"
                                title="Sửa thông tin khám & chỉ định"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </>
          ) : (
            /* TAB 2: ĐÃ HOÀN THÀNH HIẾN MÁU */
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-3">STT</th>
                  <th className="py-3 pr-3">Người hiến</th>
                  <th className="py-3 pr-3">Nhóm máu</th>
                  <th className="py-3 pr-3">Lượng máu đã hiến</th>
                  <th className="py-3 pr-3">Trạng thái</th>
                  <th className="py-3 pr-3 text-center text-emerald-700 font-bold">Mã Barcode túi máu</th>
                  <th className="py-3 text-right">Chi tiết &amp; Sửa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCompleted.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Chưa có người hiến nào hoàn thành trong sự kiện này
                    </td>
                  </tr>
                ) : (
                  filteredCompleted.map((item) => {
                    const bagCode = item.maVachTuiMau || item.barcode || `BAG-2026-${String(item.stt).padStart(6, '0')}`;
                    const isSelected = activeItem?.checkInId === item.checkInId;

                    return (
                      <tr
                        key={item.checkInId}
                        onClick={() => setActiveItem(item)}
                        className={`cursor-pointer transition ${
                          isSelected ? 'bg-emerald-50/80 font-medium' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3 pr-3 font-bold tabular-nums text-emerald-700">
                          #{String(item.stt).padStart(3, '0')}
                        </td>
                        <td className="py-3 pr-3">
                          <div className="font-semibold text-slate-900">{cleanDonorName(item.hoTen)}</div>
                          <div className="text-xs font-mono text-slate-500">{item.cccd}</div>
                        </td>
                        <td className="py-3 pr-3">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                            {item.nhomMau || 'O'}{item.rhFactor || '+'}
                          </span>
                        </td>
                        <td className="py-3 pr-3 font-bold text-emerald-700 tabular-nums">
                          {item.theTichThucTe || item.theTichDuocPhep || item.luongMauDangKy} ml
                        </td>
                        <td className="py-3 pr-3">
                          <StepBadge step="HOAN_THANH" />
                        </td>
                        <td className="py-3 pr-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="font-mono text-xs font-bold text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                              {bagCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => setBarcodeModalItem(item)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-100 hover:bg-emerald-200 px-2 py-0.5 rounded cursor-pointer transition"
                              title="In tem barcode dán lên túi máu"
                            >
                              <Printer className="h-3 w-3" />
                              In tem túi máu
                            </button>
                          </div>
                        </td>
                        <td className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveItem(item);
                                setTimeout(() => {
                                  document.getElementById('medical-detail-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }, 50);
                              }}
                              className="rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition"
                            >
                              Xem
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="rounded-lg p-1 text-slate-600 hover:text-amber-700 bg-slate-100 hover:bg-amber-100 border border-slate-200 cursor-pointer transition"
                              title="Sửa thông tin hồ sơ"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </Card>

        {/* Right Column: Processing & Execution Panel */}
        <Card className="p-5 flex-1 min-w-[340px]">
          <div id="medical-detail-panel" />
          {!activeItem ? (
            <div className="text-center py-12 space-y-3">
              <div className="h-12 w-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <HeartPulse className="h-6 w-6" />
              </div>
              <div className="font-bold text-slate-800 text-base">
                Tiến Trình Xử Lý Y Tế 4 Bước
              </div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Chọn người hiến từ danh sách để tiến hành Khám sàng lọc, Xét nghiệm nhanh hoặc Lấy máu theo lượng chỉ định.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-2xl mx-auto pt-4 text-xs">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <div className="font-bold text-slate-700">1. Khám lâm sàng</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Sinh hiệu &amp; chỉ định</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <div className="font-bold text-slate-700">2. Xét nghiệm nhanh</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Hb, virus, nhóm máu</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <div className="font-bold text-slate-700">3. Thu nhận máu</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Tạo túi máu &amp; barcode</div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-center">
                  <div className="font-bold text-slate-700">4. Lưu kho</div>
                  <div className="text-[10px] text-slate-500 mt-0.5">Cách ly QUARANTINE</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Header profile of selected donor */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-rose-700 bg-rose-100/80 border border-rose-200 px-2 py-0.5 rounded-lg">
                      STT #{String(activeItem.stt).padStart(3, '0')}
                    </span>
                    <h3 className="font-extrabold text-base text-slate-900">
                      {cleanDonorName(activeItem.hoTen)}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(activeItem)}
                      className="text-slate-400 hover:text-amber-600 p-0.5 rounded cursor-pointer"
                      title="Sửa thông tin người hiến"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                    <span>CCCD: <strong className="font-mono text-slate-700">{activeItem.cccd}</strong></span>
                    {!isCompactDonorHeader && (
                      !activeItem.isNewDonor ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">
                          🔄 Người hiến cũ (Đã hiến {activeItem.soLanHienTruoc || 1} lần)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          ✨ Người hiến mới (Lần đầu)
                        </span>
                      )
                    )}
                    {!isCompactDonorHeader && (
                      !activeItem.isNewDonor ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                          Nhóm máu hồ sơ: {activeItem.nhomMau || 'O'}{activeItem.rhFactor || '+'}
                        </span>
                      ) : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(activeItem.buocHienTai) || activeItem.nhomMau ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded">
                          ✅ Nhóm máu B2: {activeItem.nhomMau || activeItem.nhomMauSoBo || 'O'}{activeItem.rhFactor || activeItem.rhFactorSoBo || '+'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-dashed border-amber-300 px-2 py-0.5 rounded">
                          ⏳ Nhóm máu: Chờ xét nghiệm Bước 2
                        </span>
                      )
                    )}
                    {activeItem.tenBacSiKham && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                        🩺 BS khám: {activeItem.tenBacSiKham}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {!isCompactDonorHeader && <StepBadge step={activeItem.buocHienTai} />}
                  {!isCompactDonorHeader && activeItem.buocHienTai !== 'TAM_HOAN' && (
                    <button
                      type="button"
                      onClick={() => setBarcodeModalItem(activeItem)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200 shadow-2xs cursor-pointer transition"
                      title={!activeItem.isNewDonor ? `In tem Barcode có nhóm máu ${activeItem.nhomMau || 'O'}${activeItem.rhFactor || '+'}` : "In tem Barcode"}
                    >
                      <Printer className="h-3 w-3" />
                      In tem Barcode
                    </button>
                  )}
                </div>
              </div>

              {/* Visual Stepper */}
              <WorkflowStepper buocHienTai={activeItem.buocHienTai} />

              {activeItem.buocHienTai === 'TAM_HOAN' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
                  <div className="font-bold">Hồ sơ đang tạm hoãn</div>
                  <p className="mt-1 text-xs">
                    {activeItem.lyDoTamHoan || activeItem.lyDoTuChoi || 'Cần bác sĩ đánh giá lại trước khi tiếp tục quy trình.'}
                  </p>
                  <p className="mt-1 text-xs">
                    Không thể tự động chuyển bước khi chưa có kết luận y tế mới.
                  </p>
                </div>
              )}

              {/* STEP 1: Khám sàng lọc & Chỉ định lượng máu */}
              {activeItem.buocHienTai === 'CHO_KHAM' && (
                <form onSubmit={handleClinical} className="space-y-3">
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2">
                    <Stethoscope className="h-4 w-4 text-rose-600" />
                    Bước 1: Khám sàng lọc &amp; Đánh giá sinh hiệu
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700">Bác sĩ khám lâm sàng</label>
                    <input
                      type="text"
                      maxLength={150}
                      value={tenBacSiKham}
                      onChange={(e) => setTenBacSiKham(e.target.value)}
                      placeholder="Nhập họ tên bác sĩ khám lâm sàng (VD: BS. Nguyễn Văn A)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700">HA Tâm thu (mmHg)</label>
                      <input
                        type="number"
                        required
                        value={huyetApTamThu}
                        onChange={(e) => setHuyetApTamThu(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">HA Tâm trương (mmHg)</label>
                      <input
                        type="number"
                        required
                        value={huyetApTamTruong}
                        onChange={(e) => setHuyetApTamTruong(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">Nhịp tim (lần/phút)</label>
                      <input
                        type="number"
                        required
                        value={nhipTim}
                        onChange={(e) => setNhipTim(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">Cân nặng (kg)</label>
                      <input
                        type="number"
                        step="0.1"
                        required
                        value={canNang}
                        onChange={(e) => setCanNang(Number(e.target.value))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700">Kết luận khám</label>
                      <select
                        value={ketLuan}
                        onChange={(e) => setKetLuan(e.target.value as 'DAT' | 'TAM_HOAN')}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                      >
                        <option value="DAT">ĐẠT — Đủ điều kiện</option>
                        <option value="TAM_HOAN">TẠM HOÃN — Chưa đủ điều kiện</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">Chỉ định lượng máu (ml)</label>
                      <select
                        value={theTichDuocPhep}
                        onChange={(e) => setTheTichDuocPhep(Number(e.target.value) as 250 | 350 | 450)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-bold text-slate-900"
                      >
                        <option value={250}>250 ml (Cân nặng 45 - 49 kg)</option>
                        <option value={350}>350 ml (Cân nặng &ge; 50 kg)</option>
                        <option value={450}>450 ml (Cân nặng &ge; 60 kg)</option>
                      </select>
                    </div>
                  </div>

                  {ketLuan === 'TAM_HOAN' && (
                    <div>
                      <label className="text-xs font-medium text-slate-700">Lý do tạm hoãn</label>
                      <input
                        type="text"
                        required
                        value={lyDo}
                        onChange={(e) => setLyDo(e.target.value)}
                        placeholder="Nhập lý do cụ thể..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                    </div>
                  )}

                  {isDoctor ? (
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-rose-600 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer shadow-xs transition"
                    >
                      Tiếp theo — Lưu kết quả khám &amp; chuyển bước 2
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs font-semibold text-amber-800">
                      Chỉ Bác sĩ / Y tế mới có thẩm quyền kết luận lâm sàng (RBAC Matrix)
                    </div>
                  )}
                </form>
              )}

              {/* STEP 2: Xét nghiệm nhanh (Bỏ hiển thị đăng ký lượng máu theo yêu cầu) */}
              {activeItem.buocHienTai === 'CHO_XET_NGHIEM' && (
                <form onSubmit={handleRapidTest} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <TestTube2 className="h-4 w-4 text-amber-600" />
                      Bước 2: Xét nghiệm nhanh &amp; Nhóm máu sơ bộ
                    </div>
                    <button
                      type="button"
                      onClick={() => setBarcodeModalItem(activeItem)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer shadow-2xs transition"
                      title={!activeItem.isNewDonor ? `In tem Barcode có nhóm máu ${activeItem.nhomMau || 'O'}${activeItem.rhFactor || '+'}` : "In tem Barcode (Chờ XN Bước 2)"}
                    >
                      <Printer className="h-3.5 w-3.5 text-rose-600" />
                      In tem {!activeItem.isNewDonor ? `(${activeItem.nhomMau || 'O'}${activeItem.rhFactor || '+'})` : '(Chờ XN B2)'}
                    </button>
                  </div>

                  {/* Thông báo hướng dẫn nhóm máu cho Bước 2 */}
                  {!activeItem.isNewDonor ? (
                    <div className="rounded-xl border border-purple-200 bg-purple-50 p-2.5 text-xs text-purple-900 font-medium">
                      🔄 <strong>Người hiến cũ</strong>: Nhóm máu lưu trong hồ sơ là <strong>{activeItem.nhomMau || 'O'}{activeItem.rhFactor || '+'}</strong>. KTV đối chiếu phản ứng huyết thanh và xác nhận lại bên dưới.
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 font-medium">
                      ✨ <strong>Người hiến mới (Lần đầu)</strong>: Thực hiện xét nghiệm mao mạch và chọn nhóm máu xác nhận bên dưới. Sau khi lưu, hệ thống sẽ chuyển sang Bước 3 và cấp nhóm máu cho tem Barcode.
                    </div>
                  )}
                  <div>
                    <label className="text-xs font-medium text-slate-700">
                      Hemoglobin (g/dL — chuẩn: 12.0 đến 18.0 g/dL)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={hemoglobin}
                      onChange={(e) => setHemoglobin(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-bold"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="text-xs font-medium text-slate-700">HBsAg</label>
                      <select
                        value={testHbsAg}
                        onChange={(e) => setTestHbsAg(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                      >
                        <option value="AM_TINH">Âm tính</option>
                        <option value="DUONG_TINH">Dương tính</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">HCV</label>
                      <select
                        value={testHCV}
                        onChange={(e) => setTestHCV(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                      >
                        <option value="AM_TINH">Âm tính</option>
                        <option value="DUONG_TINH">Dương tính</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">HIV</label>
                      <select
                        value={testHIV}
                        onChange={(e) => setTestHIV(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                        className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                      >
                        <option value="AM_TINH">Âm tính</option>
                        <option value="DUONG_TINH">Dương tính</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-medium text-slate-700">Nhóm máu xác nhận</label>
                      <select
                        value={nhomMauXacNhan}
                        onChange={(e) => setNhomMauXacNhan(e.target.value as BloodType)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-bold"
                      >
                        <option value="A">Nhóm A</option>
                        <option value="B">Nhóm B</option>
                        <option value="AB">Nhóm AB</option>
                        <option value="O">Nhóm O</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-slate-700">Yếu tố Rh</label>
                      <select
                        value={rhFactor}
                        onChange={(e) => setRhFactor(e.target.value as RhFactor)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-bold"
                      >
                        <option value="+">Rh+ (Phổ biến)</option>
                        <option value="-">Rh- (Máu hiếm ⚠)</option>
                      </select>
                    </div>
                  </div>
                  {isDoctor ? (
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-amber-600 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 cursor-pointer shadow-xs transition"
                    >
                      Tiếp theo — Lưu xét nghiệm &amp; chuyển bước lấy máu
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs font-semibold text-amber-800">
                      Chỉ Bác sĩ / Y tế mới có thẩm quyền lưu kết quả xét nghiệm (RBAC Matrix)
                    </div>
                  )}
                </form>
              )}

              {/* STEP 3: Tiến hành hiến máu & Thu nhận túi máu (Có chọn nhanh lượng máu) */}
              {activeItem.buocHienTai === 'CHO_LAY_MAU' && (
                <form onSubmit={handleCollect} className="space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
                      <Droplets className="h-4 w-4 text-rose-600" />
                      Bước 3: Thu nhận túi máu
                    </div>
                    <button
                      type="button"
                      onClick={() => setBarcodeModalItem(activeItem)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer shadow-2xs transition"
                      title="In tem định danh dán túi máu theo STT"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      In tem dán túi máu ({activeItem.nhomMau || activeItem.nhomMauSoBo || 'O'}{activeItem.rhFactor || activeItem.rhFactorSoBo || '+'})
                    </button>
                  </div>

                  {activeItem.isNewDonor && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-900 font-medium">
                      ✅ <strong>Người hiến mới</strong>: Đã xét nghiệm nhóm máu thành công ở Bước 2 là <strong className="text-emerald-700 text-sm font-black">{activeItem.nhomMau || activeItem.nhomMauSoBo || 'O'}{activeItem.rhFactor || activeItem.rhFactorSoBo || '+'}</strong>. Tem Barcode đã có nhóm máu sẵn sàng in dán túi!
                    </div>
                  )}

                  <div>
                    <label className="text-xs font-medium text-slate-700 mb-1.5 block">
                      Chọn nhanh lượng máu cần lấy (ml):
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {[250, 350, 450].map((vol) => (
                        <button
                          key={vol}
                          type="button"
                          onClick={() => {
                            setTheTichThucTe(vol as 250 | 350 | 450);
                            void handleQuickVolume(activeItem.checkInId, vol as 250 | 350 | 450);
                          }}
                          className={`py-2 px-3 rounded-xl border text-sm font-extrabold cursor-pointer transition ${
                            theTichThucTe === vol
                              ? 'border-sky-500 bg-sky-50 text-sky-700 ring-2 ring-sky-500/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {vol} ml
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium text-slate-700">Vị trí lưu kho lạnh tạm thời</label>
                    <input
                      type="text"
                      value={viTriKhoLanhTamThoi}
                      onChange={(e) => setViTriKhoLanhTamThoi(e.target.value)}
                      placeholder="Ví dụ: Khu A - Tủ 01"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-800">
                    * Túi máu sau khi lấy sẽ được chuyển thẳng vào Kho lạnh cách ly (QUARANTINE) để theo dõi.
                  </div>

                  {isDoctor ? (
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer shadow-xs transition"
                    >
                      Tiếp theo — Hoàn tất lấy máu &amp; nhập kho QUARANTINE
                    </button>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs font-semibold text-amber-800">
                      Chỉ Bác sĩ / Y tế mới có thẩm quyền ghi nhận lấy máu (RBAC Matrix)
                    </div>
                  )}
                </form>
              )}

              {/* Status 4: Completed Card */}
              {activeItem.buocHienTai === 'HOAN_THANH' && (
                <div className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-white to-emerald-50/60 p-5 space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-emerald-600/30">
                      <CheckCircle2 className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        Đã hoàn tất quy trình tiếp nhận máu
                      </div>
                      <div className="text-base font-extrabold text-slate-900">
                        Túi máu đã được đưa vào kho lạnh thành công
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 pt-1 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                      <div className="text-[11px] text-slate-500">1. Lâm sàng</div>
                      <div className="font-bold text-emerald-600 mt-0.5">✓ Đạt khám</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                      <div className="text-[11px] text-slate-500">2. Xét nghiệm</div>
                      <div className="font-bold text-emerald-600 mt-0.5">✓ Âm tính</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
                      <div className="text-[11px] text-slate-500">3. Trạng thái túi</div>
                      <div
                        className={`font-bold mt-0.5 ${
                          activeItem.bloodBagStatus === 'IN_STOCK'
                            ? 'text-emerald-600'
                            : activeItem.bloodBagStatus === 'IN_TRANSIT'
                              ? 'text-amber-600'
                              : activeItem.bloodBagStatus === 'HOSPITAL_RECEIVED'
                                ? 'text-sky-600'
                                : 'text-blue-600'
                        }`}
                      >
                        {activeItem.bloodBagStatus === 'IN_STOCK'
                          ? 'Kho FEFO (IN_STOCK)'
                          : activeItem.bloodBagStatus === 'IN_TRANSIT'
                            ? 'Đang vận chuyển 115'
                            : activeItem.bloodBagStatus === 'HOSPITAL_RECEIVED'
                              ? 'Đã vào Bệnh viện'
                              : 'Kho QUARANTINE'}
                      </div>
                    </div>
                  </div>

                  {/* BƯỚC TIẾP THEO: SÀNG LỌC KIỂM ĐỊNH HOẶC CHUYỂN SANG ĐIỀU PHỐI */}
                  {activeItem.bloodBagStatus !== 'IN_STOCK' &&
                  activeItem.bloodBagStatus !== 'IN_TRANSIT' &&
                  activeItem.bloodBagStatus !== 'HOSPITAL_RECEIVED' ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 space-y-2.5">
                      <div className="flex items-start gap-2.5">
                        <FlaskConical className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="text-xs text-amber-950">
                          <div className="font-bold text-sm text-amber-900">
                            Bước tiếp: Sàng lọc kiểm định &amp; Sẵn sàng điều phối Bệnh viện
                          </div>
                          <p className="text-slate-600 mt-0.5 leading-relaxed">
                            Túi máu đã được thu nhận và bảo quản lưu động. Theo Thông tư 26/2013/TT-BYT, túi máu cần được sàng lọc 5 tác nhân truyền nhiễm và khẳng định nhóm máu. 
                            Sau khi xác nhận đạt chuẩn, túi máu sẽ sẵn sàng để <strong>Nhân viên y tế / Hội chữ thập đỏ</strong> điều phối chuyển giao cho Bệnh viện tiếp nhận &amp; bảo quản.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {user?.vaiTro !== 'RED_CROSS_STAFF' && (
                          <Link
                            to="/app/inventory?tab=quarantine"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-700 shadow-xs transition cursor-pointer"
                          >
                            <FlaskConical className="h-4 w-4" />
                            Chuyển sang Bàn Xét nghiệm Sàng lọc &rarr;
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleQuickStockIn(activeItem)}
                          disabled={isApprovingStock}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {isApprovingStock
                            ? 'Đang duyệt đạt chuẩn...'
                            : 'Xác nhận Đạt Chuẩn & Sẵn Sàng Điều Phối cho Viện'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-800">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        <span>Túi máu đã đạt chuẩn — Sẵn sàng điều phối chuyển giao cho Bệnh viện</span>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Link
                          to="/app/hospital"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 shadow-xs transition"
                        >
                          <Truck className="h-3.5 w-3.5 text-sky-400" />
                          Điều phối chuyển túi máu cho Bệnh viện
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                        {user?.vaiTro !== 'RED_CROSS_STAFF' && (
                          <Link
                            to="/app/inventory"
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition"
                          >
                            Xem kho bảo quản bệnh viện
                          </Link>
                        )}
                      </div>
                    </div>
                  )}

                </div>
              )}

              {/* Status 5: Deferred Card */}
              {activeItem.buocHienTai === 'TAM_HOAN' && (
                <div className="rounded-2xl border-2 border-rose-300 bg-rose-50/70 p-5 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-rose-600/30">
                      <ShieldAlert className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wider text-rose-700">
                        Hồ sơ tạm hoãn hiến máu
                      </div>
                      <div className="text-base font-extrabold text-slate-900">
                        Chưa đủ điều kiện y tế hiến máu
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-white p-3.5 text-xs space-y-1.5">
                    <div className="font-bold text-rose-700 flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4 text-rose-600" />
                      Lý do tạm hoãn y tế:
                    </div>
                    <div className="text-slate-900 pl-5 font-semibold text-sm">
                      {activeItem.lyDoTamHoan || 'Không đạt chỉ số y tế sàng lọc'}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(activeItem)}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white border border-rose-300 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Chỉnh sửa / Đánh giá lại hồ sơ
                  </button>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: In mã Barcode dán lên túi máu (Medical Blood Bag Sticker)        */}
      {/* ========================================================================= */}
      {barcodeModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <style>{`
            @media print {
              body * {
                visibility: hidden !important;
              }
              #printable-blood-bag-sticker, #printable-blood-bag-sticker * {
                visibility: visible !important;
              }
              #printable-blood-bag-sticker {
                position: fixed !important;
                left: 50% !important;
                top: 20% !important;
                transform: translateX(-50%) !important;
                width: 360px !important;
                border: 1px solid #1e293b !important;
                box-shadow: none !important;
                background: white !important;
                z-index: 99999 !important;
              }
            }
          `}</style>
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <Printer className="h-4 w-4 text-rose-600" />
                {barcodeModalItem.buocHienTai === 'HOAN_THANH'
                  ? 'In tem Barcode túi máu hoàn thành (Đầy đủ thông tin)'
                  : 'In tem Barcode định danh túi máu sơ bộ (Chờ khám lâm sàng)'}
              </div>
              <button
                type="button"
                onClick={() => setBarcodeModalItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Sticker Preview Box */}
            <div className="p-6 space-y-4">
              <div
                id="printable-blood-bag-sticker"
                className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm space-y-3"
              >
                {/* Sticker Header - Matching user attached sample */}
                <div className="text-center pb-1">
                  <div className="text-[11px] font-black uppercase tracking-wider text-rose-600">
                    HỘI CHỮ THẬP ĐỎ THÀNH PHỐ ĐỒNG NAI
                  </div>
                  <div className="text-sm font-black uppercase text-slate-900 mt-0.5">
                    NHÃN ĐỊNH DANH TÚI MÁU HIẾN
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {currentEvent?.tenSuKien || 'Chiến dịch Giọt Hồng Nghĩa Tình - TP. Biên Hòa'}
                  </div>
                </div>

                {/* Dashed line matching image */}
                <div className="border-b border-dashed border-sky-300" />

                {/* Barcode Graphic */}
                {(() => {
                  const bagStickerCode =
                    barcodeModalItem.maVachTuiMau ||
                    barcodeModalItem.barcode ||
                    `BAG-2026-${String(barcodeModalItem.stt).padStart(6, '0')}`;
                  const bagQrSrc = `/api/v1/medical/bag-qr?format=svg&code=${encodeURIComponent(bagStickerCode)}&baseUrl=${encodeURIComponent(window.location.origin)}`;
                  return (
                    <>
                      <div className="py-2 flex justify-center">
                        <BarcodeSvg value={bagStickerCode} width={280} height={60} />
                      </div>

                      {/* SỐ THỨ TỰ ĐĂNG KÝ + MÃ QR XÁC NHẬN TỚI BỆNH VIỆN */}
                      <div className="flex items-center gap-2.5">
                        <div className="flex-1 flex flex-col justify-center bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
                          <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wide">
                            Số thứ tự đăng ký (STT):
                          </span>
                          <span className="text-3xl font-black text-rose-700 font-mono leading-tight mt-0.5">
                            #{String(barcodeModalItem.stt).padStart(3, '0')}
                          </span>
                        </div>
                        <div
                          className="shrink-0 flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-white p-1.5 shadow-xs"
                          title="Quét mã QR bằng điện thoại để mở trang xác nhận túi máu đã tới bệnh viện"
                        >
                          <img
                            src={bagQrSrc}
                            alt={`QR xác nhận túi máu ${bagStickerCode} tới bệnh viện`}
                            className="h-24 w-24 block bg-white"
                          />
                          <span className="mt-0.5 text-[9px] font-bold uppercase tracking-tight text-emerald-800 whitespace-nowrap">
                            Quét QR tới BV
                          </span>
                        </div>
                      </div>
                    </>
                  );
                })()}

                <div className="border-b border-dashed border-slate-300" />

                {/* Donor & Blood Bag Info Grid */}
                <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                  <div className="space-y-1">
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase">Họ và tên người hiến:</span>
                      <div className="font-extrabold text-sm text-slate-900 uppercase">
                        {cleanDonorName(barcodeModalItem.hoTen)}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase">Số CCCD:</span>
                      <div className="font-mono font-bold text-slate-800">{barcodeModalItem.cccd}</div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase">Trạng thái:</span>
                      <div className="font-semibold text-slate-700">
                        {barcodeModalItem.buocHienTai === 'HOAN_THANH'
                          ? 'Đã thu nhận túi'
                          : barcodeModalItem.buocHienTai === 'CHO_LAY_MAU'
                            ? 'Bàn lấy máu'
                            : 'Đang sàng lọc'}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 text-right">
                    <div className={`inline-block text-center border-2 rounded-lg px-3 py-1 ${
                      !barcodeModalItem.isNewDonor
                        ? 'border-rose-600 bg-rose-50'
                        : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(barcodeModalItem.buocHienTai) || barcodeModalItem.nhomMau
                          ? 'border-emerald-600 bg-emerald-50'
                          : 'border-dashed border-amber-500 bg-amber-50'
                    }`}>
                      <div className={`text-[9px] font-bold uppercase ${
                        !barcodeModalItem.isNewDonor
                          ? 'text-rose-700'
                          : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(barcodeModalItem.buocHienTai) || barcodeModalItem.nhomMau
                            ? 'text-emerald-700'
                            : 'text-amber-800'
                      }`}>
                        Nhóm máu
                      </div>
                      <div className={`text-base font-black ${
                        !barcodeModalItem.isNewDonor
                          ? 'text-rose-900'
                          : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(barcodeModalItem.buocHienTai) || barcodeModalItem.nhomMau
                            ? 'text-emerald-900'
                            : 'text-amber-900'
                      }`}>
                        {!barcodeModalItem.isNewDonor ? (
                          <>
                            {barcodeModalItem.nhomMau || 'O'}{barcodeModalItem.rhFactor || '+'}
                            <div className="text-[9px] font-normal text-slate-500">Lịch sử hiến</div>
                          </>
                        ) : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(barcodeModalItem.buocHienTai) || barcodeModalItem.nhomMau ? (
                          <>
                            {barcodeModalItem.nhomMau || barcodeModalItem.nhomMauSoBo || 'O'}{barcodeModalItem.rhFactor || barcodeModalItem.rhFactorSoBo || '+'}
                            <div className="text-[9px] font-bold text-emerald-700">Đã XN Bước 2</div>
                          </>
                        ) : (
                          <div className="py-0.5">
                            <span className="text-xs font-black text-amber-700 block">CHỜ XN B2</span>
                            <span className="text-[8px] font-medium text-amber-600 block">Sẽ có ở Bước 3</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase">Thể tích:</span>
                      <div className="text-sm font-extrabold text-emerald-700">
                        {barcodeModalItem.theTichThucTe || barcodeModalItem.theTichDuocPhep || barcodeModalItem.luongMauDangKy} ml
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase">Ngày lấy:</span>
                      <div className="font-mono text-slate-800">
                        {new Date().toLocaleDateString('vi-VN')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Hướng dẫn & Ghi chú phân loại người cũ / người mới */}
                {!barcodeModalItem.isNewDonor ? (
                  <div className="rounded-xl border border-purple-200 bg-purple-50 p-2 text-center text-xs text-purple-900 font-semibold">
                    🔄 <strong>Người hiến cũ</strong>: Nhóm máu <span className="font-extrabold text-purple-700">{barcodeModalItem.nhomMau || 'O'}{barcodeModalItem.rhFactor || '+'}</span> đã được truy xuất tự động từ lịch sử hiến máu trong hồ sơ.
                  </div>
                ) : ['CHO_LAY_MAU', 'HOAN_THANH'].includes(barcodeModalItem.buocHienTai) || barcodeModalItem.nhomMau ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2 text-center text-xs text-emerald-900 font-semibold">
                    ✅ <strong>Người hiến mới</strong>: Đã hoàn tất xét nghiệm Bước 2! Nhóm máu <span className="font-extrabold text-emerald-700">{barcodeModalItem.nhomMau || barcodeModalItem.nhomMauSoBo || 'O'}{barcodeModalItem.rhFactor || barcodeModalItem.rhFactorSoBo || '+'}</span> đã được in lên tem sẵn sàng dán túi máu.
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-2 text-center text-xs text-amber-900 font-semibold">
                    ✨ <strong>Người hiến mới (Lần đầu)</strong>: Chưa qua Bước 2 nên tem tạm thời chưa có nhóm máu chính thức. Sau khi KTV hoàn thành Bước 2 (Xét nghiệm nhanh), hệ thống sẽ tự động cập nhật nhóm máu lên tem ở Bước 3.
                  </div>
                )}

                <div className="text-[9px] text-slate-400 text-center border-t border-slate-200 pt-1.5 italic">
                  * Dán trực tiếp lên túi máu lấy theo STT #{String(barcodeModalItem.stt).padStart(3, '0')}. Quét mã Barcode trước khi xuất / nhập kho lạnh.
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white hover:bg-rose-700 shadow-xs cursor-pointer transition"
                >
                  <Printer className="h-4 w-4" />
                  In tem dán túi máu (STT #{String(barcodeModalItem.stt).padStart(3, '0')})
                </button>
                <button
                  type="button"
                  onClick={() => setBarcodeModalItem(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: Chỉnh sửa thông tin y tế (Khám, Lượng máu, Kết luận, Bước)      */}
      {/* ========================================================================= */}
      {editModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200 my-8">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
                <Pencil className="h-4 w-4 text-amber-600" />
                Chỉnh sửa thông tin y tế — STT #{editModalItem.stt}: {cleanDonorName(editModalItem.hoTen)}
              </div>
              <button
                type="button"
                onClick={() => setEditModalItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 text-xs text-amber-900">
                Cho phép điều chỉnh các chỉ số sinh hiệu, lượng máu chỉ định hoặc kết luận nếu có sai sót trong quá trình khám và xét nghiệm.
              </div>

              {/* Section 1: Sinh hiệu */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  1. Chỉ số sinh hiệu &amp; Sức khỏe
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-700">Bác sĩ khám lâm sàng</label>
                  <input
                    type="text"
                    maxLength={150}
                    value={editTenBacSiKham}
                    onChange={(e) => setEditTenBacSiKham(e.target.value)}
                    placeholder="Nhập tên bác sĩ khám lâm sàng..."
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">HA Tâm thu</label>
                    <input
                      type="number"
                      required
                      value={editThu}
                      onChange={(e) => setEditThu(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">HA Tâm trương</label>
                    <input
                      type="number"
                      required
                      value={editTruong}
                      onChange={(e) => setEditTruong(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">Nhịp tim</label>
                    <input
                      type="number"
                      required
                      value={editTim}
                      onChange={(e) => setEditTim(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">Cân nặng (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={editKg}
                      onChange={(e) => setEditKg(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Chỉ định lượng máu & Kết luận */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  2. Chỉ định thể tích máu &amp; Kết luận
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-700">Chỉ định lượng máu cần hiến</label>
                    <select
                      value={editVol}
                      onChange={(e) => setEditVol(Number(e.target.value) as 250 | 350 | 450)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-bold text-slate-900"
                    >
                      <option value={250}>250 ml</option>
                      <option value={350}>350 ml</option>
                      <option value={450}>450 ml</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-700">Kết luận lâm sàng</label>
                    <select
                      value={editKetLuan}
                      onChange={(e) => setEditKetLuan(e.target.value as 'DAT' | 'TAM_HOAN')}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-bold"
                    >
                      <option value="DAT">ĐẠT — Đủ điều kiện</option>
                      <option value="TAM_HOAN">TẠM HOÃN</option>
                    </select>
                  </div>
                </div>
                {editKetLuan === 'TAM_HOAN' && (
                  <div>
                    <label className="text-xs font-medium text-slate-700">Lý do tạm hoãn</label>
                    <input
                      type="text"
                      value={editLyDo}
                      onChange={(e) => setEditLyDo(e.target.value)}
                      placeholder="Nhập lý do cụ thể..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                )}
              </div>

              {/* Section 3: Xét nghiệm & Nhóm máu */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  3. Xét nghiệm sàng lọc &amp; Nhóm máu
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">Hemoglobin (g/dL)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={editHb}
                      onChange={(e) => setEditHb(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">Nhóm máu</label>
                    <select
                      value={editNm}
                      onChange={(e) => setEditNm(e.target.value as BloodType)}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white font-bold"
                    >
                      <option value="A">Nhóm A</option>
                      <option value="B">Nhóm B</option>
                      <option value="AB">Nhóm AB</option>
                      <option value="O">Nhóm O</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">Yếu tố Rh</label>
                    <select
                      value={editRh}
                      onChange={(e) => setEditRh(e.target.value as RhFactor)}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white font-bold"
                    >
                      <option value="+">Rh+</option>
                      <option value="-">Rh- (Hiếm)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">HBsAg</label>
                    <select
                      value={editHbsAg}
                      onChange={(e) => setEditHbsAg(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="AM_TINH">Âm tính</option>
                      <option value="DUONG_TINH">Dương tính</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">HCV</label>
                    <select
                      value={editHcv}
                      onChange={(e) => setEditHcv(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="AM_TINH">Âm tính</option>
                      <option value="DUONG_TINH">Dương tính</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-slate-700">HIV</label>
                    <select
                      value={editHiv}
                      onChange={(e) => setEditHiv(e.target.value as 'AM_TINH' | 'DUONG_TINH')}
                      className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white"
                    >
                      <option value="AM_TINH">Âm tính</option>
                      <option value="DUONG_TINH">Dương tính</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 4: Bước quy trình hiện tại */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <label className="text-xs font-bold text-slate-700">Trạng thái bước quy trình:</label>
                <select
                  value={editStep}
                  onChange={(e) => setEditStep(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white font-semibold"
                >
                  <option value="CHO_KHAM">1. Chờ khám lâm sàng</option>
                  <option value="CHO_XET_NGHIEM">2. Chờ xét nghiệm</option>
                  <option value="CHO_LAY_MAU">3. Chờ lấy máu</option>
                  <option value="HOAN_THANH">4. Hoàn thành</option>
                  <option value="TAM_HOAN">Tạm hoãn hiến máu</option>
                </select>
              </div>

              {/* Modal Actions */}
              <div className="flex gap-3 pt-3 border-t border-slate-200">
                {isDoctor ? (
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-amber-600 py-2.5 text-sm font-bold text-white hover:bg-amber-700 cursor-pointer shadow-xs transition"
                  >
                    Lưu thay đổi thông tin
                  </button>
                ) : (
                  <div className="flex-1 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-center text-xs font-semibold text-amber-800">
                    Chỉ Bác sĩ / Y tế mới có quyền sửa đổi hồ sơ y tế (RBAC Matrix)
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setEditModalItem(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
