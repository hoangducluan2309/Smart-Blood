import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Droplets,
  Edit2,
  ExternalLink,
  FlaskConical,
  MapPin,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Thermometer,
  Truck,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card, PaginationControls } from '../components/ui';
import { useAppLayoutRefreshAction } from '../contexts/AppLayoutOutletContext';
import { useAuth } from '../contexts/AuthContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { apiRequest, ApiClientError } from '../lib/api';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2BloodBags,
  paginateItems,
} from '../lib/tv2DataScope';
import type {
  BloodBagQrData,
  BloodBagLookupDetail,
  BloodType,
  FefoBloodBag,
  HospitalItem,
  PaginationMeta,
  QuarantineBloodBag,
  RhFactor,
} from '../types/api';

const PRESET_LOCATIONS = [
  'Kho chính - Kệ A1 (2-6°C)',
  'Kho chính - Kệ A2 (2-6°C)',
  'Kho chính - Kệ B1 (2-6°C)',
  'Kho chính - Kệ B2 (2-6°C)',
  'Tủ bảo quản khẩn cấp - Ngăn 1',
  'Tủ âm sâu - Két dự phòng (-80°C)',
];

const DISCARD_REASONS = [
  'Túi máu bị rò rỉ / nứt vỡ trong lưu trữ',
  'Huyết tán / phát hiện máu đông vón bất thường',
  'Quá hạn sử dụng theo nguyên tắc FEFO',
  'Mẫu kiểm định chất lượng đối chứng không đạt',
  'Nhiệt độ bảo quản bị gián đoạn vượt ngưỡng',
  'Lý do chuyên môn khác',
];

const HOSPITAL_DONG_NAI_ID = '11111111-1111-1111-1111-111111111101';
const HOSPITAL_THONG_NHAT_ID = '11111111-1111-1111-1111-111111111102';
const DISPATCH_HOSPITAL_IDS = new Set([HOSPITAL_DONG_NAI_ID, HOSPITAL_THONG_NHAT_ID]);
const HOSPITAL_TRANSFER_PAGE_SIZE = 5;
const BLOOD_GROUPS: Array<{ blood: BloodType; rh: RhFactor }> = [
  { blood: 'O', rh: '+' },
  { blood: 'O', rh: '-' },
  { blood: 'A', rh: '+' },
  { blood: 'A', rh: '-' },
  { blood: 'B', rh: '+' },
  { blood: 'B', rh: '-' },
  { blood: 'AB', rh: '+' },
  { blood: 'AB', rh: '-' },
];

interface DispatchableBloodBag {
  id: string;
  maVachTuiMau?: string;
  maTuiMau?: string;
  nhomMau: BloodType;
  rhFactor: RhFactor;
  theTichMl?: number;
  theTich?: number;
  ngayHetHan?: string;
  daysRemaining?: number;
  viTriKhoLanh?: string | null;
}

export function InventoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isHospitalStaff = user?.vaiTro === 'HOSPITAL_STAFF';
  const [searchParams, setSearchParams] = useSearchParams();
  const [fefoBags, setFefoBags] = useState<FefoBloodBag[]>([]);
  const [fefoSummaryBags, setFefoSummaryBags] = useState<FefoBloodBag[]>([]);
  const [hospitalStockBags, setHospitalStockBags] = useState<BloodBagLookupDetail[]>([]);
  const [quarantineBags, setQuarantineBags] = useState<QuarantineBloodBag[]>([]);
  const [tab, setTab] = useState<'fefo' | 'quarantine'>(
    searchParams.get('tab') === 'quarantine' ? 'quarantine' : 'fefo',
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'quarantine' || t === 'fefo') {
      setTab(t);
    }
  }, [searchParams]);

  // Filter states
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [filterGroup, setFilterGroup] = useState<BloodType | ''>('');
  const [filterRh, setFilterRh] = useState<RhFactor | ''>('');
  const [filterExpiry, setFilterExpiry] = useState<'RED' | 'YELLOW' | 'GREEN' | ''>('');
  const [filterVolume, setFilterVolume] = useState<string>('');

  // Pagination states
  const [fefoPage, setFefoPage] = useState(1);
  const [fefoLimit, setFefoLimit] = useState<'10' | '20' | '50' | 'all'>('10');
  const [fefoPagination, setFefoPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [quarPage, setQuarPage] = useState(1);
  const [quarLimit, setQuarLimit] = useState<'10' | '20' | '50' | 'all'>('10');
  const [quarPagination, setQuarPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [hospitalStockPage, setHospitalStockPage] = useState(1);
  const [hospitalStockSearch, setHospitalStockSearch] = useState('');
  const [hospitalStockGroupFilter, setHospitalStockGroupFilter] = useState('');

  // Modal & Selection states
  const [selectedBag, setSelectedBag] = useState<QuarantineBloodBag | null>(null);
  const [ketQuaSangLoc, setKetQuaSangLoc] = useState<'DAT' | 'KHONG_DAT'>('DAT');
  const [nhomMauChinhThuc, setNhomMauChinhThuc] = useState<BloodType>('O');
  const [rhFactorChinhThuc, setRhFactorChinhThuc] = useState<RhFactor>('+');
  const [viTriKhoLanh, setViTriKhoLanh] = useState('Kho chính - Kệ B2 (2-6°C)');

  // Modal: Add Blood Bag
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addNhomMau, setAddNhomMau] = useState<BloodType>('O');
  const [addRh, setAddRh] = useState<RhFactor>('+');
  const [addVolume, setAddVolume] = useState<250 | 350 | 450>(350);
  const [addLocation, setAddLocation] = useState('Kho chính - Kệ A1 (2-6°C)');
  const [addQuantity, setAddQuantity] = useState<number>(1);
  const [addSource, setAddSource] = useState('Tiếp nhận ngoại viện / Điều chuyển dự trữ');
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  // Modal: Edit Location
  const [editingBag, setEditingBag] = useState<FefoBloodBag | null>(null);
  const [editLocationValue, setEditLocationValue] = useState('');
  const [editNote, setEditNote] = useState('');
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  const inventoryGroupSummary = useMemo(() => {
    const stock = isHospitalStaff ? hospitalStockBags : fefoSummaryBags;
    const counts = new Map<string, number>();
    for (const bag of stock) {
      const key = `${bag.nhomMau}${bag.rhFactor}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return BLOOD_GROUPS.map((group) => ({
      ...group,
      count: counts.get(`${group.blood}${group.rh}`) ?? 0,
    }));
  }, [fefoSummaryBags, hospitalStockBags, isHospitalStaff]);

  const filteredHospitalStock = useMemo(() => {
    const query = hospitalStockSearch.trim().toLowerCase();
    return hospitalStockBags.filter((bag) => {
      const group = `${bag.nhomMau}${bag.rhFactor}`;
      const matchesSearch =
        !query ||
        bag.maVachTuiMau.toLowerCase().includes(query) ||
        group.toLowerCase().includes(query);
      return matchesSearch && (!hospitalStockGroupFilter || group === hospitalStockGroupFilter);
    });
  }, [hospitalStockBags, hospitalStockGroupFilter, hospitalStockSearch]);

  // Modal: Discard Bag
  const [discardingBag, setDiscardingBag] = useState<FefoBloodBag | null>(null);
  const [discardReasonValue, setDiscardReasonValue] = useState(DISCARD_REASONS[0]);
  const [discardNoteValue, setDiscardNoteValue] = useState('');
  const [isSubmittingDiscard, setIsSubmittingDiscard] = useState(false);

  // Modal: Dispatch a blood bag
  const [hospitalsList, setHospitalsList] = useState<HospitalItem[]>([]);
  const [dispatchingBag, setDispatchingBag] = useState<DispatchableBloodBag | null>(null);
  const [dispatchMode, setDispatchMode] = useState<'HOSPITAL' | 'CUSTOM'>('HOSPITAL');
  const [dispatchDestinationId, setDispatchDestinationId] = useState(HOSPITAL_THONG_NHAT_ID);
  const [dispatchCustomDestination, setDispatchCustomDestination] = useState('');
  const [dispatchVehicle, setDispatchVehicle] = useState('60B-115.88');
  const [dispatchDriverHotline, setDispatchDriverHotline] = useState('0912345678');
  const [dispatchModalError, setDispatchModalError] = useState<string | null>(null);
  const [isSubmittingDispatch, setIsSubmittingDispatch] = useState(false);

  // Modal: QR Code Label
  const [qrBag, setQrBag] = useState<FefoBloodBag | null>(null);
  const [qrData, setQrData] = useState<BloodBagQrData | null>(null);
  const [isLoadingQr, setIsLoadingQr] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadFefo = useCallback(async () => {
    try {
      const queryParams: Record<string, string | number> = {
        limit: 'all',
      };
      if (debouncedSearch.trim()) queryParams.search = debouncedSearch.trim();
      if (filterGroup) queryParams.nhomMau = filterGroup;
      if (filterRh) queryParams.rhFactor = filterRh;
      if (filterExpiry) queryParams.expiryLevel = filterExpiry;
      if (filterVolume) queryParams.theTich = Number(filterVolume);

      const res = await apiRequest<FefoBloodBag[]>('/api/v1/inventory/fefo-list', {
        query: queryParams,
      });
      const filteredBags = filterTv2BloodBags(res.data);
      setFefoSummaryBags(filteredBags);
      const result = paginateItems(filteredBags, fefoPage, fefoLimit);
      setFefoBags(result.items);
      setFefoPagination({
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      });
      if (result.page !== fefoPage) setFefoPage(result.page);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách túi máu FEFO');
    }
  }, [fefoPage, fefoLimit, debouncedSearch, filterGroup, filterRh, filterExpiry, filterVolume]);

  const loadQuarantine = useCallback(async () => {
    try {
      const queryParams: Record<string, string | number> = {
        limit: 'all',
      };
      if (debouncedSearch.trim()) queryParams.search = debouncedSearch.trim();
      if (filterGroup) queryParams.nhomMau = filterGroup;
      if (filterRh) queryParams.rhFactor = filterRh;
      if (filterVolume) queryParams.theTich = Number(filterVolume);

      const res = await apiRequest<QuarantineBloodBag[]>('/api/v1/inventory/quarantine', {
        query: queryParams,
      });
      const result = paginateItems(filterTv2BloodBags(res.data), quarPage, quarLimit);
      setQuarantineBags(result.items);
      setQuarPagination({
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
      });
      if (result.page !== quarPage) setQuarPage(result.page);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách cách ly');
    }
  }, [quarPage, quarLimit, debouncedSearch, filterGroup, filterRh, filterVolume]);

  const loadHospitalStock = useCallback(async () => {
    if (!user?.hospitalId) {
      setHospitalStockBags([]);
      setError('Tài khoản bệnh viện chưa được gắn với bệnh viện.');
      return;
    }

    try {
      const res = await apiRequest<BloodBagLookupDetail[]>('/api/v1/hospital/blood-bags/active');
      setHospitalStockBags(
        res.data
          .filter(
            (bag) =>
              bag.trangThai === 'HOSPITAL_RECEIVED' &&
              bag.destinationHospitalId?.toLowerCase() === user.hospitalId?.toLowerCase(),
          )
          .sort((a, b) => a.daysRemaining - b.daysRemaining),
      );
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể tải kho máu của bệnh viện đang đăng nhập',
      );
    }
  }, [user?.hospitalId]);

  const loadHospitalsList = useCallback(async () => {
    try {
      const res = await apiRequest<HospitalItem[]>('/api/v1/hospital/hospitals');
      setHospitalsList(res.data ?? []);
    } catch {
      // ignore fallback
    }
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (isHospitalStaff) {
        await loadHospitalStock();
      } else {
        await Promise.all([loadFefo(), loadQuarantine()]);
      }
    } finally {
      setIsLoading(false);
    }
  }, [isHospitalStaff, loadFefo, loadHospitalStock, loadQuarantine]);

  useEffect(() => {
    void loadHospitalsList();
  }, [loadHospitalsList]);

  const refreshToolbar = useCallback(() => {
    void loadAll();
  }, [loadAll]);
  useAppLayoutRefreshAction(isHospitalStaff ? refreshToolbar : null);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // WebSocket for real-time inventory updates
  useEffect(() => {
    const socket = createNamespaceSocket('/inventory');
    socket.on('inventory:stock_changed', () => {
      void loadAll();
    });
    return () => {
      socket.disconnect();
    };
  }, [loadAll]);

  const handleResetFilters = () => {
    setSearch('');
    setFilterGroup('');
    setFilterRh('');
    setFilterExpiry('');
    setFilterVolume('');
    setFefoPage(1);
    setQuarPage(1);
  };

  // 1. Submit Add Manual Blood Bag
  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsSubmittingAdd(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/api/v1/inventory/manual', {
        method: 'POST',
        body: {
          nhomMau: addNhomMau,
          rhFactor: addRh,
          theTich: addVolume,
          viTriKhoLanh: addLocation.trim() || undefined,
          trangThai: 'IN_STOCK',
          nguonGoc: addSource.trim() || undefined,
          quantity: Math.max(1, Math.min(100, addQuantity || 1)),
        },
      });
      const importedCount = Math.max(1, Math.min(100, addQuantity || 1));
      setNotice(`Đã nhập thành công ${importedCount} túi máu ${addNhomMau}${addRh} (${addVolume}ml) vào kho!`);
      setAddQuantity(1);
      setIsAddModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Nhập túi máu mới thất bại');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  // 2. Submit Edit Location
  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingBag) return;
    setIsSubmittingEdit(true);
    setError(null);
    setNotice(null);
    try {
      const bagCode = editingBag.maTuiMau || editingBag.maVachTuiMau;
      await apiRequest(`/api/v1/inventory/blood-bag/${editingBag.id}`, {
        method: 'PATCH',
        body: {
          viTriKhoLanh: editLocationValue.trim() || undefined,
          ghiChu: editNote.trim() || undefined,
        },
      });
      setNotice(`Đã cập nhật vị trí bảo quản cho túi máu ${bagCode}!`);
      setEditingBag(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật vị trí túi máu thất bại');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // 3. Submit Discard Bag
  const handleDiscardSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!discardingBag) return;
    setIsSubmittingDiscard(true);
    setError(null);
    setNotice(null);
    try {
      const bagCode = discardingBag.maTuiMau || discardingBag.maVachTuiMau;
      const fullReason = discardNoteValue.trim()
        ? `${discardReasonValue} (${discardNoteValue.trim()})`
        : discardReasonValue;
      await apiRequest(`/api/v1/inventory/blood-bag/${discardingBag.id}/discard`, {
        method: 'POST',
        body: { lyDoHuy: fullReason },
      });
      setNotice(`Đã xuất hủy thành công túi máu ${bagCode}!`);
      setDiscardingBag(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xuất hủy túi máu thất bại');
    } finally {
      setIsSubmittingDiscard(false);
    }
  };

  // 4. Open QR Code Modal
  const handleOpenQr = async (bag: FefoBloodBag) => {
    setQrBag(bag);
    setQrData(null);
    setIsLoadingQr(true);
    setError(null);
    try {
      const res = await apiRequest<BloodBagQrData>(`/api/v1/inventory/blood-bag/${bag.id}/qr`);
      setQrData(res.data);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải mã QR túi máu');
    } finally {
      setIsLoadingQr(false);
    }
  };

  // 5. Lab Screening Result Submit
  const handleLabSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedBag) return;
    setError(null);
    setNotice(null);
    try {
      const bagCode = selectedBag.maTuiMau || selectedBag.maVachTuiMau;
      await apiRequest(`/api/v1/inventory/blood-bag/${selectedBag.id}/lab-result`, {
        method: 'POST',
        body: {
          ketQuaSangLoc,
          nhomMauChinhThuc,
          rhFactorChinhThuc,
          viTriKhoLanh: viTriKhoLanh.trim() || undefined,
        },
      });
      setNotice(`Đã cập nhật xét nghiệm sàng lọc cho túi ${bagCode}!`);
      setSelectedBag(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật kết quả sàng lọc thất bại');
    }
  };

  const handleQuickApproveQuarantine = async (bag: QuarantineBloodBag) => {
    setError(null);
    setNotice(null);
    try {
      const bagCode = bag.maTuiMau || bag.maVachTuiMau;
      await apiRequest(`/api/v1/inventory/blood-bag/${bag.id}/lab-result`, {
        method: 'POST',
        body: {
          ketQuaSangLoc: 'DAT',
          nhomMauChinhThuc: bag.nhomMau,
          rhFactorChinhThuc: bag.rhFactor,
          viTriKhoLanh: 'Kho chính - Kệ A1 (2-6°C)',
        },
      });
      setNotice(`Đã duyệt đạt chuẩn & chuyển túi ${bagCode} vào Kho FEFO sẵn sàng điều phối!`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Duyệt đạt chuẩn thất bại');
    }
  };

  const selectableHospitals = useMemo(() => {
    const partnerHospitals = hospitalsList.filter((hospital) =>
      DISPATCH_HOSPITAL_IDS.has(hospital.id.toLowerCase()),
    );
    if (!isHospitalStaff || !user?.hospitalId) return partnerHospitals;
    return partnerHospitals.filter(
      (hospital) => hospital.id.toLowerCase() !== user.hospitalId?.toLowerCase(),
    );
  }, [hospitalsList, isHospitalStaff, user?.hospitalId]);

  const handleOpenDispatch = (bag: DispatchableBloodBag) => {
    setDispatchingBag(bag);
    setDispatchModalError(null);
    setDispatchVehicle('60B-115.88');
    setDispatchDriverHotline('0912345678');
    setDispatchCustomDestination('');
    if (selectableHospitals.length > 0) {
      setDispatchMode('HOSPITAL');
      setDispatchDestinationId(selectableHospitals[0].id);
    } else if (user?.hospitalId?.toLowerCase() === HOSPITAL_DONG_NAI_ID) {
      setDispatchMode('HOSPITAL');
      setDispatchDestinationId(HOSPITAL_THONG_NHAT_ID);
    } else if (user?.hospitalId?.toLowerCase() === HOSPITAL_THONG_NHAT_ID) {
      setDispatchMode('HOSPITAL');
      setDispatchDestinationId(HOSPITAL_DONG_NAI_ID);
    } else {
      setDispatchMode('CUSTOM');
      setDispatchDestinationId('');
    }
  };

  const handleDispatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dispatchingBag) return;

    if (dispatchMode === 'HOSPITAL' && !dispatchDestinationId) {
      setDispatchModalError('Vui lòng chọn bệnh viện tiếp nhận.');
      return;
    }
    if (dispatchMode === 'CUSTOM' && dispatchCustomDestination.trim().length < 2) {
      setDispatchModalError('Vui lòng nhập nơi xuất đi (tối thiểu 2 ký tự).');
      return;
    }

    const bagCode = dispatchingBag.maVachTuiMau || dispatchingBag.maTuiMau || 'túi máu';
    setIsSubmittingDispatch(true);
    setError(null);
    setDispatchModalError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        dispatchId: string;
        tenBenhVienXuat: string;
        tenBenhVien: string;
        maVachTuiMau: string;
      }>('/api/v1/hospital/dispatch-bag', {
        method: 'POST',
        body: {
          bagId: dispatchingBag.id,
          hospitalId: dispatchMode === 'HOSPITAL' ? dispatchDestinationId : null,
          destinationName: dispatchMode === 'CUSTOM' ? dispatchCustomDestination.trim() : null,
          ...(dispatchMode === 'HOSPITAL'
            ? {
                bienSoXe: dispatchVehicle.trim(),
                taiXeHotline: dispatchDriverHotline.replace(/[^0-9]/g, '').trim(),
              }
            : {}),
        },
      });
      setNotice(
        `Đã xuất kho túi ${res.data.maVachTuiMau || bagCode}, điều phối từ ${res.data.tenBenhVienXuat} đến ${res.data.tenBenhVien}. Mã chuyến: ${res.data.dispatchId.slice(0, 8).toUpperCase()}.`,
      );
      setDispatchingBag(null);
      await loadAll();
    } catch (err) {
      setDispatchModalError(
        err instanceof ApiClientError ? err.message : 'Không thể xuất kho điều phối túi máu',
      );
    } finally {
      setIsSubmittingDispatch(false);
    }
  };

  const hasActiveFilters = Boolean(
    search || filterGroup || filterRh || filterExpiry || filterVolume,
  );

  const hospitalStockPageCount = Math.max(
    1,
    Math.ceil(filteredHospitalStock.length / HOSPITAL_TRANSFER_PAGE_SIZE),
  );
  const visibleHospitalStock = filteredHospitalStock.slice(
    (hospitalStockPage - 1) * HOSPITAL_TRANSFER_PAGE_SIZE,
    hospitalStockPage * HOSPITAL_TRANSFER_PAGE_SIZE,
  );

  useEffect(() => {
    if (hospitalStockPage > hospitalStockPageCount) {
      setHospitalStockPage(hospitalStockPageCount);
    }
  }, [hospitalStockPage, hospitalStockPageCount]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Droplets className="h-6 w-6 text-rose-600" />
            Kho máu &amp; Điều phối FEFO
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Theo dõi tồn kho thời gian thực, quản lý phân loại 8 nhóm máu và xuất kho ưu tiên hạn dùng (First Expired, First Out)
          </p>
        </div>

        <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 cursor-pointer transition-colors"
          >
            <Plus className="h-4 w-4" />
            Nhập túi máu
          </button>

          {!isHospitalStaff && (
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin text-rose-600' : ''}`} />
              Làm mới
            </button>
          )}
        </div>
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-bold text-slate-900">Tổng hợp tồn kho theo nhóm máu</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isHospitalStaff
                ? 'Số túi đã tiếp nhận tại bệnh viện'
                : 'Số túi FEFO theo danh sách và bộ lọc hiện tại'}
            </p>
          </div>
          <Badge tone="blue">
            Tổng: {inventoryGroupSummary.reduce((sum, group) => sum + group.count, 0)} túi
          </Badge>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {inventoryGroupSummary.map((group) => {
            const firstDispatchableBag = isHospitalStaff
              ? hospitalStockBags.find(
                  (bag) =>
                    bag.nhomMau === group.blood &&
                    bag.rhFactor === group.rh &&
                    bag.daysRemaining > 0,
                )
              : undefined;
            const canQuickDispatch = Boolean(isHospitalStaff && user?.hospitalId && firstDispatchableBag);

            if (canQuickDispatch && firstDispatchableBag) {
              return (
                <button
                  key={`${group.blood}${group.rh}`}
                  type="button"
                  onClick={() => handleOpenDispatch(firstDispatchableBag)}
                  title={`Xuất kho nhanh nhóm ${group.blood}${group.rh} theo FEFO`}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2 py-2 hover:border-sky-400 hover:bg-sky-100/70 cursor-pointer transition-colors"
                >
                  <BloodGroupPill group={group.blood} rh={group.rh} />
                  <span className="text-sm font-bold tabular-nums text-slate-800">
                    {group.count} túi
                  </span>
                </button>
              );
            }

            return (
              <div
                key={`${group.blood}${group.rh}`}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2"
              >
                <BloodGroupPill group={group.blood} rh={group.rh} />
                <span className="text-sm font-bold tabular-nums text-slate-800">
                  {group.count} túi
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      {!isHospitalStaff && (
        <>
      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('fefo');
              setSearchParams({ tab: 'fefo' });
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer transition-colors ${
              tab === 'fefo'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Kho sẵn sàng FEFO ({fefoPagination.total || fefoBags.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('quarantine');
              setSearchParams({ tab: 'quarantine' });
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold cursor-pointer transition-colors ${
              tab === 'quarantine'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Chờ sàng lọc / Cách ly ({quarPagination.total || quarantineBags.length})
          </button>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Đặt lại bộ lọc
          </button>
        )}
      </div>

      {/* Filter Toolbar */}
      <Card className="p-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Barcode & Location */}
          <div className="relative lg:col-span-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setFefoPage(1);
                setQuarPage(1);
              }}
              placeholder="Mã túi (BAG-...), vị trí..."
              className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-1.5 text-sm text-slate-800 placeholder-slate-400 focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500"
            />
          </div>

          {/* Blood Group Filter */}
          <div>
            <select
              value={filterGroup}
              onChange={(e) => {
                setFilterGroup(e.target.value as BloodType | '');
                setFefoPage(1);
                setQuarPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-800 bg-white focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
            >
              <option value="">Tất cả nhóm máu (A, B, AB, O)</option>
              <option value="O">Nhóm O</option>
              <option value="A">Nhóm A</option>
              <option value="B">Nhóm B</option>
              <option value="AB">Nhóm AB</option>
            </select>
          </div>

          {/* Rh Factor Filter */}
          <div>
            <select
              value={filterRh}
              onChange={(e) => {
                setFilterRh(e.target.value as RhFactor | '');
                setFefoPage(1);
                setQuarPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-800 bg-white focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
            >
              <option value="">Tất cả yếu tố Rh (+ / -)</option>
              <option value="+">Rh dương (+)</option>
              <option value="-">Rh âm (-) [Nhóm hiếm]</option>
            </select>
          </div>

          {/* Expiry Tier Filter */}
          {tab === 'fefo' && (
            <div>
              <select
                value={filterExpiry}
                onChange={(e) => {
                  setFilterExpiry(e.target.value as 'RED' | 'YELLOW' | 'GREEN' | '');
                  setFefoPage(1);
                }}
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-800 bg-white focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
              >
                <option value="">Tất cả mức FEFO</option>
                <option value="RED">🔴 RED (Cận hạn &lt; 7 ngày)</option>
                <option value="YELLOW">🟡 YELLOW (Cảnh báo 7 - 15 ngày)</option>
                <option value="GREEN">🟢 GREEN (An toàn &gt; 15 ngày)</option>
              </select>
            </div>
          )}

          {/* Volume Filter */}
          <div>
            <select
              value={filterVolume}
              onChange={(e) => {
                setFilterVolume(e.target.value);
                setFefoPage(1);
                setQuarPage(1);
              }}
              className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-800 bg-white focus:border-rose-500 focus:outline-none focus:ring-1 focus:ring-rose-500 cursor-pointer"
            >
              <option value="">Tất cả thể tích</option>
              <option value="250">250 ml</option>
              <option value="350">350 ml</option>
              <option value="450">450 ml</option>
            </select>
          </div>
        </div>
      </Card>

      {/* Main Content Area */}
      {tab === 'fefo' ? (
        <Card className="p-4 space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 bg-slate-50/50">
                <tr>
                  <th className="py-3 px-3">Mã túi máu</th>
                  <th className="py-3 px-3">Nhóm máu</th>
                  <th className="py-3 px-3">Thể tích</th>
                  <th className="py-3 px-3">Hạn sử dụng &amp; Thời gian</th>
                  <th className="py-3 px-3">Vị trí kho lạnh</th>
                  <th className="py-3 px-3">Tiến độ hạn dùng FEFO</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fefoBags.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Droplets className="h-8 w-8 text-slate-300" />
                        <p className="font-medium text-slate-600">
                          Không tìm thấy túi máu nào trong kho sẵn sàng
                        </p>
                        <p className="text-xs text-slate-400">
                          {hasActiveFilters
                            ? 'Thử điều chỉnh hoặc đặt lại bộ lọc tìm kiếm'
                            : 'Nhấn nút "Nhập túi máu" để thêm túi mới'}
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  fefoBags.map((bag) => {
                    const barcode = bag.maTuiMau || bag.maVachTuiMau || 'BAG-UNKNOWN';
                    const volume = bag.theTichMl || bag.theTich || 0;
                    const days = bag.daysRemaining ?? 0;
                    const shelfProgress = Math.min(100, Math.max(5, (days / 35) * 100));

                    return (
                      <tr key={bag.id} className="hover:bg-slate-50/60 transition-colors">
                        {/* Barcode & QR Code */}
                        <td className="py-3 px-3">
                          <button
                            type="button"
                            onClick={() => void handleOpenQr(bag)}
                            className="inline-flex items-center gap-1.5 font-mono font-bold text-slate-900 tracking-wide text-xs bg-slate-100 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 px-2.5 py-1 rounded-md border border-slate-200 transition-colors cursor-pointer group shadow-2xs"
                            title="Nhấn để xem & in tem mã QR"
                          >
                            <QrCode className="h-3.5 w-3.5 text-rose-500 group-hover:scale-110 transition-transform" />
                            <span>{barcode}</span>
                          </button>
                        </td>

                        {/* Blood Group */}
                        <td className="py-3 px-3">
                          <BloodGroupPill group={bag.nhomMau} rh={bag.rhFactor} />
                        </td>

                        {/* Volume */}
                        <td className="py-3 px-3 tabular-nums font-semibold text-slate-800">
                          {volume} ml
                        </td>

                        {/* Expiry Date */}
                        <td className="py-3 px-3">
                          <div className="tabular-nums font-medium text-slate-900 text-xs">
                            {bag.ngayHetHan ? bag.ngayHetHan.slice(0, 10) : '—'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Lấy ngày: {bag.ngayLayMau ? bag.ngayLayMau.slice(0, 10) : '—'}
                          </div>
                        </td>

                        {/* Storage Location */}
                        <td className="py-3 px-3">
                          <div className="inline-flex items-center gap-1.5 text-xs text-slate-700 bg-slate-100/90 border border-slate-200 px-2 py-1 rounded-lg">
                            <MapPin className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                            <span className="font-medium truncate max-w-[140px]">
                              {bag.viTriKhoLanh || 'Chưa phân kệ'}
                            </span>
                          </div>
                        </td>

                        {/* FEFO Progress */}
                        <td className="py-3 px-3 min-w-[170px]">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <Badge
                              tone={
                                bag.expiryLevel === 'RED'
                                  ? 'red'
                                  : bag.expiryLevel === 'YELLOW'
                                    ? 'amber'
                                    : 'emerald'
                              }
                            >
                              {bag.expiryLevel} ({days} ngày)
                            </Badge>
                            <span className="text-[11px] text-slate-400 font-mono">
                              {days <= 0 ? 'Hết hạn' : `còn ${days}d`}
                            </span>
                          </div>
                          <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className={`h-1.5 rounded-full transition-all ${
                                bag.expiryLevel === 'RED'
                                  ? 'bg-rose-600'
                                  : bag.expiryLevel === 'YELLOW'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                              }`}
                              style={{ width: `${shelfProgress}%` }}
                            />
                          </div>
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenDispatch(bag)}
                              title="Xuất kho và điều phối túi máu"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 cursor-pointer transition-colors shadow-2xs"
                            >
                              <Truck className="h-3 w-3" />
                              Xuất kho
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleOpenQr(bag)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/60 px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer transition-colors shadow-2xs"
                              title="Xem & in mã QR túi máu"
                            >
                              <QrCode className="h-3 w-3 text-rose-600" />
                              QR
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setEditingBag(bag);
                                setEditLocationValue(bag.viTriKhoLanh || '');
                                setEditNote('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 cursor-pointer transition-colors shadow-2xs"
                              title="Cập nhật vị trí kho lạnh"
                            >
                              <Edit2 className="h-3 w-3 text-slate-500" />
                              Sửa
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setDiscardingBag(bag);
                                setDiscardReasonValue(DISCARD_REASONS[0]);
                                setDiscardNoteValue('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors shadow-2xs"
                              title="Xuất hủy túi máu hỏng / quá hạn"
                            >
                              <Trash2 className="h-3 w-3 text-rose-500" />
                              Hủy
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
              <span>Hiển thị mỗi trang:</span>
              <select
                value={fefoLimit}
                onChange={(e) => {
                  setFefoLimit(e.target.value as '10' | '20' | '50' | 'all');
                  setFefoPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:border-rose-500 focus:outline-none cursor-pointer"
              >
                <option value="10">10 dòng</option>
                <option value="20">20 dòng</option>
                <option value="50">50 dòng</option>
                <option value="all">Tất cả</option>
              </select>
              <span>
                (Tổng số:{' '}
                <strong className="text-slate-800">{fefoPagination.total}</strong> túi máu)
              </span>
            </div>

            <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
              <span>
                Trang <strong>{fefoPagination.page}</strong> / {fefoPagination.totalPages || 1}
              </span>
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFefoPage((p) => Math.max(1, p - 1))}
                  disabled={fefoPagination.page <= 1}
                  className="rounded-lg border border-slate-300 bg-white p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFefoPage((p) => Math.min(fefoPagination.totalPages || 1, p + 1))
                  }
                  disabled={fefoPagination.page >= (fefoPagination.totalPages || 1)}
                  className="rounded-lg border border-slate-300 bg-white p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        /* Tab Quarantine */
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3">
            <FlaskConical className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950">
              <span className="font-bold text-sm text-amber-900 block">
                Bàn Xét Nghiệm &amp; Sàng Lọc Túi Máu (Dành cho Nhân viên y tế sàng lọc)
              </span>
              <p className="text-slate-600 mt-1 leading-relaxed">
                Tất cả túi máu sau khi lấy tại điểm hiến máu bắt buộc lưu tại <strong>Kho Cách Ly (QUARANTINE)</strong>.
                Theo Thông tư 26/2013/TT-BYT, Nhân viên y tế sàng lọc tiến hành xét nghiệm 5 tác nhân truyền nhiễm (HIV, Viêm gan B, Viêm gan C, Giang mai, Sốt rét) và đối chứng nhóm máu chính thức.
                Chỉ khi xác nhận <strong>ĐẠT CHUẨN</strong>, túi máu mới chuyển sang <strong>Kho Máu &amp; FEFO Hội Chữ Thập Đỏ</strong> để điều phối cho Bệnh viện.
              </p>
            </div>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2 p-4 space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 bg-slate-50/50">
                  <tr>
                    <th className="py-3 px-3">Mã túi máu</th>
                    <th className="py-3 px-3">Sơ bộ</th>
                    <th className="py-3 px-3">Thể tích</th>
                    <th className="py-3 px-3">Ngày lấy máu</th>
                    <th className="py-3 px-3">Vị trí tạm</th>
                    <th className="py-3 px-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quarantineBags.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <CheckCircle2 className="h-8 w-8 text-emerald-400" />
                          <p className="font-medium text-slate-600">
                            Không có túi máu nào đang cách ly chờ xét nghiệm
                          </p>
                          <p className="text-xs text-slate-400">
                            Tất cả túi máu thu nhận đã được xét nghiệm và nhập kho chính thức.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    quarantineBags.map((bag) => {
                      const barcode = bag.maTuiMau || bag.maVachTuiMau || 'BAG-UNKNOWN';
                      const volume = bag.theTichMl || bag.theTich || 0;
                      const isSelected = selectedBag?.id === bag.id;

                      return (
                        <tr
                          key={bag.id}
                          className={`transition-colors ${
                            isSelected ? 'bg-amber-50/80' : 'hover:bg-slate-50/60'
                          }`}
                        >
                          <td className="py-3 px-3">
                            <span className="font-mono font-bold text-slate-900 text-xs bg-slate-100 px-2 py-1 rounded border border-slate-200">
                              {barcode}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <BloodGroupPill group={bag.nhomMau} rh={bag.rhFactor} />
                          </td>
                          <td className="py-3 px-3 tabular-nums font-semibold text-slate-800">
                            {volume} ml
                          </td>
                          <td className="py-3 px-3 tabular-nums text-xs text-slate-600">
                            {bag.ngayLayMau?.slice(0, 10)}
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600">
                            {bag.viTriKhoLanh || 'Kệ cách ly tạm'}
                          </td>
                          <td className="py-3 px-3 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => void handleQuickApproveQuarantine(bag)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-semibold cursor-pointer shadow-2xs transition-colors"
                              title="Duyệt đạt chuẩn ngay vào Kho FEFO"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Duyệt đạt
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedBag(bag);
                                setNhomMauChinhThuc(bag.nhomMau);
                                setRhFactorChinhThuc(bag.rhFactor);
                                setViTriKhoLanh(bag.viTriKhoLanh || 'Kho chính - Kệ B2 (2-6°C)');
                              }}
                              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                                isSelected
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-slate-900 text-white hover:bg-slate-800'
                              }`}
                            >
                              <FlaskConical className="h-3.5 w-3.5" />
                              Sàng lọc
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Quarantine Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 text-xs text-slate-500">
              <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
                <span>Số dòng:</span>
                <select
                  value={quarLimit}
                  onChange={(e) => {
                    setQuarLimit(e.target.value as '10' | '20' | '50' | 'all');
                    setQuarPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 cursor-pointer"
                >
                  <option value="10">10</option>
                  <option value="20">20</option>
                  <option value="50">50</option>
                  <option value="all">Tất cả</option>
                </select>
                <span>(Tổng: {quarPagination.total} túi)</span>
              </div>

              <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
                <span>
                  Trang {quarPagination.page} / {quarPagination.totalPages || 1}
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setQuarPage((p) => Math.max(1, p - 1))}
                    disabled={quarPagination.page <= 1}
                    className="rounded-lg border border-slate-300 bg-white p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQuarPage((p) => Math.min(quarPagination.totalPages || 1, p + 1))
                    }
                    disabled={quarPagination.page >= (quarPagination.totalPages || 1)}
                    className="rounded-lg border border-slate-300 bg-white p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </Card>

          {/* Right Lab Result Form */}
          <Card className="p-5 h-fit sticky top-6">
            {!selectedBag ? (
              <div className="text-sm text-slate-500 text-center py-12 flex flex-col items-center gap-2">
                <FlaskConical className="h-10 w-10 text-slate-300" />
                <p className="font-semibold text-slate-700">Chưa chọn túi máu cách ly</p>
                <p className="text-xs text-slate-400 max-w-[220px]">
                  Chọn nút "Sàng lọc" trên danh sách bên trái để nhập kết quả kiểm định chính thức.
                </p>
              </div>
            ) : (
              <form onSubmit={handleLabSubmit} className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      Sàng lọc túi {selectedBag.maTuiMau || selectedBag.maVachTuiMau}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Thể tích:{' '}
                      <strong className="text-slate-800">
                        {selectedBag.theTichMl || selectedBag.theTich} ml
                      </strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedBag(null)}
                    className="text-slate-400 hover:text-slate-600 p-1"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Kết quả sàng lọc huyết thanh
                  </label>
                  <select
                    value={ketQuaSangLoc}
                    onChange={(e) => setKetQuaSangLoc(e.target.value as 'DAT' | 'KHONG_DAT')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-medium focus:ring-1 focus:ring-rose-500"
                  >
                    <option value="DAT">✅ ĐẠT (Chuyển nhập kho FEFO Hội CTĐ)</option>
                    <option value="KHONG_DAT">❌ KHÔNG ĐẠT (Hủy bỏ DISCARDED)</option>
                  </select>
                </div>

                {/* 5 Viral Test Items Required by TT 26/2013/TT-BYT */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5 text-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    5 Tác nhân sàng lọc bắt buộc (TT 26/2013):
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-slate-700">
                    <span className="flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> HIV: Âm tính
                    </span>
                    <span className="flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> HBV (Viêm gan B): Âm tính
                    </span>
                    <span className="flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> HCV (Viêm gan C): Âm tính
                    </span>
                    <span className="flex items-center gap-1 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Giang mai: Âm tính
                    </span>
                    <span className="flex items-center gap-1 font-medium col-span-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" /> Ký sinh trùng Sốt rét: Âm tính
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-700 mb-1 block">
                      Nhóm máu chính thức
                    </label>
                    <select
                      value={nhomMauChinhThuc}
                      onChange={(e) => setNhomMauChinhThuc(e.target.value as BloodType)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-semibold"
                    >
                      <option value="O">Nhóm O</option>
                      <option value="A">Nhóm A</option>
                      <option value="B">Nhóm B</option>
                      <option value="AB">Nhóm AB</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-700 mb-1 block">
                      Yếu tố Rh
                    </label>
                    <select
                      value={rhFactorChinhThuc}
                      onChange={(e) => setRhFactorChinhThuc(e.target.value as RhFactor)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-semibold"
                    >
                      <option value="+">Rh+ (Dương)</option>
                      <option value="-">Rh- (Âm - Hiếm)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Vị trí chuyển kho lạnh
                  </label>
                  <input
                    type="text"
                    value={viTriKhoLanh}
                    onChange={(e) => setViTriKhoLanh(e.target.value)}
                    placeholder="VD: Kho chính - Kệ B2"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {PRESET_LOCATIONS.slice(0, 3).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setViTriKhoLanh(loc)}
                        className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded cursor-pointer"
                      >
                        {loc.split(' (')[0]}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer shadow-sm transition-colors flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Nhân viên Y tế Xác nhận Đạt Chuẩn &amp; Nhập Kho FEFO Hội CTĐ
                </button>
              </form>
            )}
          </Card>
        </div>
        </div>
      )}
        </>
      )}

      {isHospitalStaff && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Kho bệnh viện &amp; Điều phối FEFO
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Chọn túi đang lưu tại bệnh viện để xuất kho đến bệnh viện đối tác hoặc nhập nơi tiếp nhận khác. Túi được ưu tiên theo hạn dùng FEFO.
              </p>
            </div>
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800">
              Sẵn sàng điều phối: {hospitalStockBags.length} túi
            </span>
          </div>

          {!user?.hospitalId && (
            <Alert
              tone="error"
              message="Tài khoản bệnh viện chưa được gắn với đơn vị quản lý kho."
            />
          )}

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={hospitalStockSearch}
                onChange={(event) => {
                  setHospitalStockSearch(event.target.value);
                  setHospitalStockPage(1);
                }}
                placeholder="Tìm mã túi hoặc nhóm máu..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </label>
            <select
              value={hospitalStockGroupFilter}
              onChange={(event) => {
                setHospitalStockGroupFilter(event.target.value);
                setHospitalStockPage(1);
              }}
              aria-label="Lọc kho bệnh viện theo nhóm máu"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
            >
              <option value="">Tất cả nhóm máu</option>
              {BLOOD_GROUPS.map((group) => (
                <option key={`${group.blood}${group.rh}`} value={`${group.blood}${group.rh}`}>
                  {group.blood}{group.rh}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 bg-slate-50/60 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-3">Mã túi máu</th>
                  <th className="py-3 px-3">Nhóm máu</th>
                  <th className="py-3 px-3">Thể tích</th>
                  <th className="py-3 px-3">Hạn sử dụng FEFO</th>
                  <th className="py-3 px-3">Vị trí kho</th>
                  <th className="py-3 px-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleHospitalStock.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-400">
                      {hospitalStockBags.length === 0
                        ? 'Chưa có túi máu đã tiếp nhận trong kho bệnh viện để điều phối'
                        : 'Không tìm thấy túi máu phù hợp với nội dung tìm kiếm hoặc bộ lọc'}
                    </td>
                  </tr>
                ) : (
                  visibleHospitalStock.map((bag) => (
                    <tr key={bag.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                        {bag.maVachTuiMau}
                      </td>
                      <td className="py-3 px-3">
                        <BloodGroupPill group={bag.nhomMau} rh={bag.rhFactor} />
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700">
                        {bag.theTich} ml
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">
                          {bag.ngayHetHan?.slice(0, 10) || '—'}
                        </div>
                        <div className={`text-xs ${bag.daysRemaining <= 0 ? 'text-rose-600' : 'text-slate-500'}`}>
                          {bag.daysRemaining <= 0 ? 'Đã hết hạn' : `Còn ${bag.daysRemaining} ngày`}
                        </div>
                        <div className="text-xs text-slate-500">
                          Nhận:{' '}
                          {bag.thoiGianTiepNhan
                            ? new Date(bag.thoiGianTiepNhan).toLocaleDateString('vi-VN', {
                                day: '2-digit',
                                month: '2-digit',
                                year: 'numeric',
                              })
                            : bag.ngayLayMau?.slice(0, 10) || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600">
                        {bag.viTriKhoLanh || 'Chưa phân kệ'}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenDispatch(bag)}
                          disabled={!user?.hospitalId || bag.daysRemaining <= 0}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          Xuất kho
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationControls
            page={hospitalStockPage}
            totalPages={hospitalStockPageCount}
            total={filteredHospitalStock.length}
            pageSize={HOSPITAL_TRANSFER_PAGE_SIZE}
            onPageChange={setHospitalStockPage}
            itemLabel="túi máu"
          />
        </Card>
      )}

      {dispatchingBag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Xuất kho điều phối máu</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Túi được khóa và ghi nhận hành trình ngay khi xác nhận xuất kho.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDispatchingBag(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Đóng"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-sm">
              <div className="font-mono font-bold text-slate-900">
                {dispatchingBag.maVachTuiMau || dispatchingBag.maTuiMau}
              </div>
              <div className="mt-1 text-xs text-slate-600">
                Nhóm {dispatchingBag.nhomMau}{dispatchingBag.rhFactor} ·{' '}
                {dispatchingBag.theTichMl || dispatchingBag.theTich || 0} ml · Hạn dùng{' '}
                {dispatchingBag.ngayHetHan?.slice(0, 10) || '—'}
              </div>
            </div>

            <form onSubmit={handleDispatchSubmit} className="space-y-3">
              {dispatchModalError && <Alert tone="error" message={dispatchModalError} />}

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Nơi tiếp nhận / Đơn vị xuất đi (*)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDispatchMode('HOSPITAL');
                      setDispatchModalError(null);
                      if (!dispatchDestinationId && selectableHospitals.length > 0) {
                        setDispatchDestinationId(selectableHospitals[0].id);
                      }
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                      dispatchMode === 'HOSPITAL'
                        ? 'border-sky-600 bg-sky-50 text-sky-800 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Chọn bệnh viện đối tác
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDispatchMode('CUSTOM');
                      setDispatchModalError(null);
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                      dispatchMode === 'CUSTOM'
                        ? 'border-sky-600 bg-sky-50 text-sky-800 shadow-2xs'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Nhập nơi xuất đi khác
                  </button>
                </div>

                {dispatchMode === 'HOSPITAL' ? (
                  <select
                    value={dispatchDestinationId}
                    onChange={(e) => setDispatchDestinationId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">-- Chọn bệnh viện tiếp nhận --</option>
                    {selectableHospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.tenBenhVien}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="space-y-1">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={250}
                      value={dispatchCustomDestination}
                      onChange={(e) => setDispatchCustomDestination(e.target.value)}
                      placeholder="VD: Khoa Hồi sức tích cực, Phòng mổ cấp cứu, Bệnh viện ngoài..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-600 focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500">
                      Dùng khi xuất sang khoa/phòng nội viện, trung tâm y tế hoặc đơn vị ngoài danh sách.
                    </p>
                  </div>
                )}
              </div>

              {dispatchMode === 'HOSPITAL' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Biển số xe
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={20}
                      value={dispatchVehicle}
                      onChange={(e) => setDispatchVehicle(e.target.value)}
                      placeholder="VD: 60B-115.88"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Hotline tài xế
                    </label>
                    <input
                      type="tel"
                      required
                      pattern="[0-9+ ().-]{9,20}"
                      value={dispatchDriverHotline}
                      onChange={(e) => setDispatchDriverHotline(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setDispatchingBag(null)}
                  disabled={isSubmittingDispatch}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmittingDispatch ||
                    (dispatchMode === 'HOSPITAL'
                      ? !dispatchDestinationId
                      : dispatchCustomDestination.trim().length < 2)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Truck className="h-4 w-4" />
                  {isSubmittingDispatch ? 'Đang xuất kho...' : 'Xác nhận xuất kho'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: NHẬP TÚI MÁU THỦ CÔNG / NGOẠI VIỆN */}
      {/* ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
                  <Droplets className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Nhập túi máu mới vào kho</h3>
                  <p className="text-xs text-slate-500">
                    Bổ sung túi máu từ nguồn điều chuyển, ngoại viện hoặc dự trữ
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Nhóm máu *
                  </label>
                  <select
                    value={addNhomMau}
                    onChange={(e) => setAddNhomMau(e.target.value as BloodType)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-bold"
                  >
                    <option value="O">Nhóm O</option>
                    <option value="A">Nhóm A</option>
                    <option value="B">Nhóm B</option>
                    <option value="AB">Nhóm AB</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Yếu tố Rh *
                  </label>
                  <select
                    value={addRh}
                    onChange={(e) => setAddRh(e.target.value as RhFactor)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-bold"
                  >
                    <option value="+">Rh dương (+)</option>
                    <option value="-">Rh âm (-) [Nhóm máu hiếm]</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Thể tích chuẩn *
                  </label>
                  <select
                    value={addVolume}
                    onChange={(e) => setAddVolume(Number(e.target.value) as 250 | 350 | 450)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-semibold"
                  >
                    <option value={250}>250 ml</option>
                    <option value={350}>350 ml (Chuẩn hiến máu)</option>
                    <option value={450}>450 ml</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 mb-1 block">
                    Số lượng túi *
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAddQuantity((prev) => Math.max(1, prev - 1))}
                      disabled={addQuantity <= 1}
                      className="h-9 w-9 rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      aria-label="Giảm số lượng"
                    >
                      -
                    </button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={addQuantity === 0 ? '' : String(addQuantity)}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '');
                        if (raw === '') {
                          setAddQuantity(0);
                          return;
                        }
                        const val = Number.parseInt(raw, 10);
                        setAddQuantity(Math.min(100, val));
                      }}
                      onBlur={() => {
                        if (addQuantity < 1) setAddQuantity(1);
                      }}
                      className="w-20 rounded-xl border border-slate-300 px-3 py-2 text-center text-sm font-semibold focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                    />
                    <button
                      type="button"
                      onClick={() => setAddQuantity((prev) => Math.min(100, prev + 1))}
                      disabled={addQuantity >= 100}
                      className="h-9 w-9 rounded-xl border border-slate-300 bg-white text-base font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                      aria-label="Tăng số lượng"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Vị trí bảo quản kho lạnh
                </label>
                <input
                  type="text"
                  value={addLocation}
                  onChange={(e) => setAddLocation(e.target.value)}
                  placeholder="VD: Kho chính - Kệ A1"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {PRESET_LOCATIONS.slice(0, 4).map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setAddLocation(loc)}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-2 py-0.5 rounded cursor-pointer"
                    >
                      {loc.split(' (')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Nguồn gốc / Ghi chú điều chuyển
                </label>
                <input
                  type="text"
                  value={addSource}
                  onChange={(e) => setAddSource(e.target.value)}
                  placeholder="VD: Tiếp nhận ngoại viện, Điều chuyển từ BV Chợ Rẫy..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                />
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <Thermometer className="h-4 w-4 text-rose-500" />
                  Quy chuẩn mã vạch &amp; Hạn dùng FEFO:
                </p>
                <p>
                  • Hệ thống tự động cấp mã vạch định dạng <code className="font-mono font-bold text-slate-800">BAG-2026-XXXXXX</code>.
                </p>
                <p>• Hạn sử dụng được tính tự động 35 ngày kể từ thời điểm nhập kho.</p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAdd}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmittingAdd ? 'Đang lưu...' : 'Xác nhận nhập kho'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: SỬA VỊ TRÍ KHO LẠNH */}
      {/* ========================================================================= */}
      {editingBag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className={`flex items-center gap-2 ${isHospitalStaff ? 'self-start sm:pr-40 -mt-1' : ''}`}>
                <div className="rounded-xl bg-blue-100 p-2 text-blue-600">
                  <MapPin className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Cập nhật vị trí lưu trữ kho
                  </h3>
                  <p className="text-xs text-slate-500">
                    Túi máu:{' '}
                    <span className="font-mono font-bold text-slate-800">
                      {editingBag.maTuiMau || editingBag.maVachTuiMau}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingBag(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <BloodGroupPill group={editingBag.nhomMau} rh={editingBag.rhFactor} />
                <div className="text-xs">
                  <span className="font-semibold text-slate-800">
                    {editingBag.theTichMl || editingBag.theTich} ml
                  </span>
                  <span className="text-slate-400 mx-1.5">•</span>
                  <span className="text-slate-600">
                    Hạn dùng: {editingBag.ngayHetHan ? editingBag.ngayHetHan.slice(0, 10) : '—'}
                  </span>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Vị trí kho lạnh mới *
                </label>
                <input
                  type="text"
                  value={editLocationValue}
                  onChange={(e) => setEditLocationValue(e.target.value)}
                  placeholder="VD: Kho chính - Kệ B2"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:ring-1 focus:ring-rose-500"
                  required
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {PRESET_LOCATIONS.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setEditLocationValue(loc)}
                      className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 px-2 py-0.5 rounded cursor-pointer"
                    >
                      {loc.split(' (')[0]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Ghi chú điều chỉnh vị trí (tùy chọn)
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="VD: Sắp xếp lại tủ đông số 2..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingBag(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmittingEdit ? 'Đang lưu...' : 'Lưu vị trí'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: XUẤT HỦY TÚI MÁU (XÓA / HỦY MẪU HỎNG) */}
      {/* ========================================================================= */}
      {discardingBag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md p-6 space-y-4 shadow-2xl border-rose-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-rose-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-rose-900">
                    Xác nhận xuất hủy túi máu
                  </h3>
                  <p className="text-xs text-rose-700">
                    Thao tác này sẽ đánh dấu túi máu là DISCARDED và loại khỏi kho FEFO
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDiscardingBag(null)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleDiscardSubmit} className="space-y-4">
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-800 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-sm">
                    {discardingBag.maTuiMau || discardingBag.maVachTuiMau}
                  </span>
                  <BloodGroupPill group={discardingBag.nhomMau} rh={discardingBag.rhFactor} />
                </div>
                <p>
                  Thể tích: <strong>{discardingBag.theTichMl || discardingBag.theTich} ml</strong> • Hạn dùng: {discardingBag.ngayHetHan ? discardingBag.ngayHetHan.slice(0, 10) : '—'}
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Lý do xuất hủy *
                </label>
                <select
                  value={discardReasonValue}
                  onChange={(e) => setDiscardReasonValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-medium"
                >
                  {DISCARD_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-700 mb-1 block">
                  Mô tả chi tiết nguyên nhân hủy (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={discardNoteValue}
                  onChange={(e) => setDiscardNoteValue(e.target.value)}
                  placeholder="Ghi rõ tình trạng túi máu, biên bản kiểm tra..."
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDiscardingBag(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingDiscard}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer shadow-sm transition-colors disabled:opacity-50"
                >
                  {isSubmittingDiscard ? 'Đang hủy...' : 'Xác nhận xuất hủy'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: TEM MÃ QR & THÔNG TIN TÚI MÁU (BLOOD BAG QR LABEL) */}
      {/* ========================================================================= */}
      {qrBag && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <Card className="w-full max-w-md p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150 border-rose-100">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-rose-100 p-2 text-rose-600">
                  <QrCode className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Tem Mã QR Túi Máu Y Tế
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mã định danh duy nhất cho điều phối &amp; tiếp nhận tại Bệnh viện
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setQrBag(null);
                  setQrData(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content: Printable Blood Bag Label */}
            {isLoadingQr ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400">
                <RefreshCw className="h-8 w-8 animate-spin text-rose-600" />
                <p className="text-xs font-medium">Đang tạo mã QR chuẩn y tế...</p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Visual Blood Bag Label Card */}
                <div className="border-2 border-dashed border-rose-300 rounded-2xl p-4 bg-gradient-to-b from-rose-50/50 to-white text-center space-y-3">
                  <div className="flex items-center justify-between border-b border-rose-100 pb-2">
                    <div className="flex items-center gap-1.5 text-xs font-black uppercase text-rose-700 tracking-wider">
                      <Droplets className="h-4 w-4 text-rose-600 fill-rose-600" />
                      SmartBlood • Kho Máu Trung Tâm
                    </div>
                    <span className="text-[10px] bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded font-bold">
                      2-6°C
                    </span>
                  </div>

                  {/* QR Image */}
                  <div className="flex justify-center py-1">
                    {qrData?.qrDataUrl ? (
                      <div className="p-2 bg-white rounded-xl shadow-xs border border-slate-200 inline-block">
                        <img
                          src={qrData.qrDataUrl}
                          alt="Mã QR túi máu"
                          className="w-48 h-48 mx-auto"
                        />
                      </div>
                    ) : (
                      <div className="w-48 h-48 bg-slate-100 rounded-xl flex items-center justify-center text-xs text-slate-400">
                        Chưa có ảnh QR
                      </div>
                    )}
                  </div>

                  {/* Barcode & Blood Group */}
                  <div className="space-y-1">
                    <div className="font-mono text-lg font-black text-slate-900 tracking-wider">
                      {qrBag.maTuiMau || qrBag.maVachTuiMau}
                    </div>
                    <div className="flex items-center justify-center gap-2">
                      <BloodGroupPill group={qrBag.nhomMau} rh={qrBag.rhFactor} />
                      <span className="font-bold text-sm text-slate-800">
                        {qrBag.theTichMl || qrBag.theTich} ml
                      </span>
                    </div>
                  </div>

                  {/* Specs Grid */}
                  <div className="grid grid-cols-2 gap-2 text-left bg-white p-2.5 rounded-xl border border-rose-100 text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Ngày lấy máu</span>
                      <span className="font-semibold text-slate-800">
                        {qrBag.ngayLayMau ? qrBag.ngayLayMau.slice(0, 10) : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Hạn sử dụng (FEFO)</span>
                      <span className="font-bold text-rose-600">
                        {qrBag.ngayHetHan ? qrBag.ngayHetHan.slice(0, 10) : '—'}
                      </span>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-slate-100">
                      <span className="text-[10px] text-slate-400 block">Vị trí kho lạnh</span>
                      <span className="font-medium text-slate-700">
                        {qrBag.viTriKhoLanh || 'Kho chính - Kệ A1'}
                      </span>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-500 italic">
                    Quét mã QR này tại cổng tiếp nhận Bệnh viện để ghi nhận tự động bệnh viện tiếp nhận, thời gian và người xác nhận.
                  </p>
                </div>

                {/* Actions */}
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
                    >
                      <Printer className="h-4 w-4 text-slate-600" />
                      In tem dán túi
                    </button>

                    {qrData?.qrDataUrl && (
                      <a
                        href={qrData.qrDataUrl}
                        download={`${qrBag.maTuiMau || qrBag.maVachTuiMau}-qr.png`}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
                      >
                        <QrCode className="h-4 w-4 text-slate-600" />
                        Tải ảnh QR
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const code = qrBag.maTuiMau || qrBag.maVachTuiMau;
                      setQrBag(null);
                      navigate(`/app/hospital?scan=${code}`);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer shadow-sm transition-colors"
                  >
                    <ExternalLink className="h-4 w-4" />
                    Chuyển sang màn hình Điều phối &amp; Tiếp nhận Bệnh viện
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
