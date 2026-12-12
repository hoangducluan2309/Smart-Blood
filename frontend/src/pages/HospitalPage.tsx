import {
  AlertCircle,
  Ambulance,
  Building2,
  Check,
  CheckCircle2,
  Droplets,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Thermometer,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, Badge, BloodGroupPill, Card, PaginationControls } from '../components/ui';
import { useAppLayoutRefreshAction } from '../contexts/AppLayoutOutletContext';
import { useAuth } from '../contexts/AuthContext';
import { useCoalescedCallback } from '../hooks/useCoalescedCallback';
import { apiRequest, ApiClientError } from '../lib/api';
import { formatDateTimeVi, formatDateVi, formatTimeVi } from '../lib/formatters';
import { createNamespaceSocket } from '../lib/socket';
import {
  filterTv2Dispatches,
  filterTv2Hospitals,
} from '../lib/tv2DataScope';
import type {
  BloodBagLookupDetail,
  BloodType,
  DispatchItem,
  EmergencyRequestRecord,
  HospitalItem,
  RhFactor,
} from '../types/api';
import { SosPanel } from './SosPanel';

const BAG_LIST_PAGE_SIZE = 5;
const DISPATCH_HOSPITAL_IDS = new Set([
  '11111111-1111-1111-1111-111111111101',
  '11111111-1111-1111-1111-111111111102',
]);
const DEFAULT_DISPATCH_HOSPITAL_ID = '11111111-1111-1111-1111-111111111102';

interface DispatchCartItem {
  id: string;
  bloodType: BloodType;
  rhFactor: RhFactor;
  unitsNeeded: number;
  selectedBagIds?: string[];
}

function sameHospitalId(left?: string | null, right?: string | null): boolean {
  return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
}

function parseDispatchBloodItems(nhomMauList?: string | null): DispatchCartItem[] {
  if (!nhomMauList) return [];
  const counts = new Map<string, DispatchCartItem>();
  for (const raw of nhomMauList.split(',')) {
    const token = raw.trim();
    const match = /^(AB|A|B|O)([+-])$/.exec(token);
    if (!match) continue;
    const bloodType = match[1] as BloodType;
    const rhFactor = match[2] as RhFactor;
    const key = `${bloodType}${rhFactor}`;
    const existing = counts.get(key);
    if (existing) {
      existing.unitsNeeded += 1;
    } else {
      counts.set(key, { id: key, bloodType, rhFactor, unitsNeeded: 1 });
    }
  }
  return Array.from(counts.values());
}

function renderBloodGroupPills(listString?: string | null) {
  if (!listString) return <span className="text-slate-400 text-xs font-mono">—</span>;
  const groups = listString.split(',').map((s) => s.trim()).filter(Boolean);
  return (
    <div className="flex flex-wrap gap-1">
      {groups.map((grp, idx) => (
        <span
          key={idx}
          className={`px-2 py-0.5 rounded text-[11px] font-black font-mono shadow-2xs border ${
            grp.endsWith('-')
              ? 'bg-rose-100 text-rose-800 border-rose-300'
              : 'bg-sky-100 text-sky-800 border-sky-300'
          }`}
        >
          {grp}
        </span>
      ))}
    </div>
  );
}

export function HospitalPage() {
  const { user, hospitalProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isHospitalStaff = user?.vaiTro === 'HOSPITAL_STAFF';
  const isRedCrossStaff = user?.vaiTro === 'RED_CROSS_STAFF';
  const isAdmin = user?.vaiTro === 'ADMIN';

  // Khối tiếp nhận xe 115, quét QR nhập kho và phát lệnh SOS chỉ dành cho Bệnh viện (hoặc Admin test)
  const canHospitalReceive = isHospitalStaff || isAdmin;

  // Khối điều phối chuyển giao túi máu sau hiến dành cho Nhân viên y tế / Hội chữ thập đỏ (hoặc Admin test)
  const canDispatchToHospital = isRedCrossStaff || isAdmin;

  const [dispatches, setDispatches] = useState<DispatchItem[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyRequestRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);
  const [activeBags, setActiveBags] = useState<BloodBagLookupDetail[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [liveReceiptNotice, setLiveReceiptNotice] = useState<{
    tenBenhVien: string;
    maVachTuiMau: string;
    nhomMau: string;
    rhFactor: string;
  } | null>(null);
  const [dispatchFilterTab, setDispatchFilterTab] = useState<'ALL' | 'IN_TRANSIT' | 'DELIVERED'>('ALL');
  const [dispatchPage, setDispatchPage] = useState(1);
  const [dispatchSearch, setDispatchSearch] = useState('');
  const [dispatchHospitalFilter, setDispatchHospitalFilter] = useState('');
  const [dispatchBloodGroupFilter, setDispatchBloodGroupFilter] = useState('');

  useEffect(() => {
    if (location.hash === '#dispatch-history-section') {
      document.getElementById('dispatch-history-section')?.scrollIntoView({ behavior: 'smooth' });
    } else if (location.hash === '#hospital-sos-list') {
      document.getElementById('hospital-sos-list')?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [location.hash]);

  // QR Scan / Verify & Receive form (HOSPITAL_STAFF, ADMIN, RED_CROSS_STAFF)
  const [receiveBagCode, setReceiveBagCode] = useState('');
  const [tempRecorded, setTempRecorded] = useState(4.0);
  const [xacNhanNhomMau, setXacNhanNhomMau] = useState<BloodType>('O');
  const [xacNhanRh, setXacNhanRh] = useState<RhFactor>('+');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string>('');
  const [bagDetail, setBagDetail] = useState<BloodBagLookupDetail | null>(null);
  const [isLoadingLookup, setIsLoadingLookup] = useState(false);
  const [isSubmittingReceive, setIsSubmittingReceive] = useState(false);
  const [lastReceipt, setLastReceipt] = useState<{
    bagId: string;
    maVachTuiMau: string;
    nhomMau: BloodType;
    rhFactor: RhFactor;
    theTich: number;
    trangThai: string;
    tenBenhVien: string;
    thoiGianTiepNhan: string;
    receiverEmail: string;
  } | null>(null);

  // Dispatch FEFO form (ADMIN / RED_CROSS_STAFF)
  const [dispHospitalId, setDispHospitalId] = useState(DEFAULT_DISPATCH_HOSPITAL_ID);
  const [dispBlood, setDispBlood] = useState<BloodType>('O');
  const [dispRh, setDispRh] = useState<RhFactor>('+');
  const [dispUnits, setDispUnits] = useState(1);
  const [bagFilterBySelectedGroup, setBagFilterBySelectedGroup] = useState(true);
  const [dispatchCart, setDispatchCart] = useState<DispatchCartItem[]>([]);
  const [editingCartId, setEditingCartId] = useState<string | null>(null);
  const [editCartBlood, setEditCartBlood] = useState<BloodType>('O');
  const [editCartRh, setEditCartRh] = useState<RhFactor>('+');
  const [editCartUnits, setEditCartUnits] = useState(1);
  const [bienSoXe, setBienSoXe] = useState('60B-115.88');
  const [taiXeHotline, setTaiXeHotline] = useState('0912345678');
  const [dispEmergencyId, setDispEmergencyId] = useState('');

  // Edit & Delete existing IN_TRANSIT dispatch modals
  const [editingDispatch, setEditingDispatch] = useState<DispatchItem | null>(null);
  const [editDispHospitalId, setEditDispHospitalId] = useState(DEFAULT_DISPATCH_HOSPITAL_ID);
  const [editDispBienSoXe, setEditDispBienSoXe] = useState('');
  const [editDispHotline, setEditDispHotline] = useState('');
  const [editDispItems, setEditDispItems] = useState<DispatchCartItem[]>([]);
  const [editDispNewBlood, setEditDispNewBlood] = useState<BloodType>('O');
  const [editDispNewRh, setEditDispNewRh] = useState<RhFactor>('+');
  const [editDispNewUnits, setEditDispNewUnits] = useState(1);
  const [editDispError, setEditDispError] = useState<string | null>(null);
  const [savingDispEdit, setSavingDispEdit] = useState(false);
  const [deletingDispatch, setDeletingDispatch] = useState<DispatchItem | null>(null);
  const [deletingDisp, setDeletingDisp] = useState(false);
  const [qrBagModal, setQrBagModal] = useState<{
    code: string;
    dispatchCode: string;
    hospitalName: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    setError(null);
    const [dispResult, hospResult, bagsResult, emergResult] = await Promise.allSettled([
      apiRequest<DispatchItem[]>('/api/v1/hospital/dispatches', { query: { limit: 'all' } }),
      apiRequest<HospitalItem[]>('/api/v1/hospital/hospitals'),
      apiRequest<BloodBagLookupDetail[]>('/api/v1/hospital/blood-bags/active'),
      apiRequest<EmergencyRequestRecord[]>('/api/v1/hospital/emergency-requests'),
    ]);

    const errors: string[] = [];

    if (dispResult.status === 'fulfilled') {
      setDispatches(filterTv2Dispatches(dispResult.value.data));
    } else {
      errors.push(
        dispResult.reason instanceof ApiClientError
          ? dispResult.reason.message
          : 'Không thể tải lịch sử điều phối',
      );
    }

    if (hospResult.status === 'fulfilled') {
      const scopedHospitals = filterTv2Hospitals(hospResult.value.data);
      setHospitals(scopedHospitals);
      if (scopedHospitals.length > 0) {
        setSelectedHospitalId((prev) => prev || user?.hospitalId || scopedHospitals[0].id);
      }
    } else {
      errors.push(
        hospResult.reason instanceof ApiClientError
          ? hospResult.reason.message
          : 'Không thể tải danh sách bệnh viện',
      );
    }

    if (bagsResult.status === 'fulfilled') {
      setActiveBags(bagsResult.value.data || []);
    } else {
      errors.push(
        bagsResult.reason instanceof ApiClientError
          ? bagsResult.reason.message
          : 'Không thể tải danh sách túi máu',
      );
    }

    if (emergResult.status === 'fulfilled') {
      setEmergencies(
        (emergResult.value.data || []).filter((item) => !/^BA-WS-911$/i.test(item.maBenhAn ?? '')),
      );
    } else {
      errors.push(
        emergResult.reason instanceof ApiClientError
          ? emergResult.reason.message
          : 'Không thể tải danh sách lệnh SOS',
      );
    }

    if (errors.length > 0) {
      setError(errors[0]);
    }
  }, [user?.hospitalId]);

  const coalescedLoadData = useCoalescedCallback(loadData, 150);
  useAppLayoutRefreshAction(isHospitalStaff ? coalescedLoadData : null);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Lookup Bag by Code (race-safe: ignores stale responses if user scans/types faster than network)
  const latestLookupCodeRef = useRef('');
  const lookupBag = useCallback(async (code: string) => {
    const trimmed = code.trim();
    latestLookupCodeRef.current = trimmed;
    if (!trimmed || trimmed.length < 5) {
      setBagDetail(null);
      return;
    }
    setIsLoadingLookup(true);
    try {
      const res = await apiRequest<BloodBagLookupDetail>(
        `/api/v1/hospital/blood-bag/lookup/${encodeURIComponent(trimmed)}`,
      );
      if (latestLookupCodeRef.current !== trimmed) return;
      setBagDetail(res.data);
      if (res.data.destinationHospitalId) {
        setSelectedHospitalId(res.data.destinationHospitalId);
      }
      if (res.data.nhomMau) {
        setXacNhanNhomMau(res.data.nhomMau);
      }
      if (res.data.rhFactor) {
        setXacNhanRh(res.data.rhFactor);
      }
    } catch {
      if (latestLookupCodeRef.current === trimmed) {
        setBagDetail(null);
      }
    } finally {
      if (latestLookupCodeRef.current === trimmed) {
        setIsLoadingLookup(false);
      }
    }
  }, []);

  // Listen to ?scan= param from URL
  useEffect(() => {
    const scanParam = searchParams.get('scan');
    if (scanParam) {
      setReceiveBagCode(scanParam);
      void lookupBag(scanParam);
      const timer = setTimeout(() => {
        document.getElementById('hospital-reception-section')?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [searchParams, lookupBag]);

  useEffect(() => {
    const emergencyId = searchParams.get('emergencyId');
    if (!emergencyId || !canDispatchToHospital) return;

    setDispEmergencyId(emergencyId);
    const hospitalId = searchParams.get('hospitalId');
    if (hospitalId && DISPATCH_HOSPITAL_IDS.has(hospitalId.toLowerCase())) {
      setDispHospitalId(hospitalId);
    }

    const bloodType = searchParams.get('bloodType');
    if (bloodType && ['A', 'B', 'AB', 'O'].includes(bloodType)) {
      setDispBlood(bloodType as BloodType);
    }
    const rhFactor = searchParams.get('rhFactor');
    if (rhFactor === '+' || rhFactor === '-') setDispRh(rhFactor);
    const units = Number(searchParams.get('units'));
    if (Number.isInteger(units) && units > 0) setDispUnits(units);

    document.getElementById('hospital-dispatch-form')?.scrollIntoView({ behavior: 'smooth' });
  }, [searchParams, canDispatchToHospital]);

  useEffect(() => {
    const hospitalSocket = createNamespaceSocket('/hospital');
    const inventorySocket = createNamespaceSocket('/inventory');

    hospitalSocket.on('hospital:bag_received', (payload?: {
      tenBenhVien?: string;
      maVachTuiMau?: string;
      nhomMau?: string;
      rhFactor?: string;
    }) => {
      coalescedLoadData();
      if (payload?.maVachTuiMau) {
        if (
          latestLookupCodeRef.current &&
          latestLookupCodeRef.current.toLowerCase() === payload.maVachTuiMau.toLowerCase()
        ) {
          void lookupBag(payload.maVachTuiMau);
        }
        setLiveReceiptNotice({
          tenBenhVien: payload.tenBenhVien || 'Bệnh viện',
          maVachTuiMau: payload.maVachTuiMau,
          nhomMau: payload.nhomMau || '',
          rhFactor: payload.rhFactor || '',
        });
      }
    });

    hospitalSocket.on('hospital:dispatch_created', coalescedLoadData);
    hospitalSocket.on('emergency:red_alert', coalescedLoadData);
    hospitalSocket.on('emergency:updated', coalescedLoadData);
    inventorySocket.on('inventory:stock_changed', coalescedLoadData);

    return () => {
      hospitalSocket.disconnect();
      inventorySocket.disconnect();
    };
  }, [coalescedLoadData, lookupBag]);

  const addOrMergeCartItem = (
    bloodType: BloodType,
    rhFactor: RhFactor,
    unitsToAdd: number,
    specificBagId?: string,
  ) => {
    setError(null);
    setNotice(null);
    const available = inStockBags.filter(
      (b) => b.nhomMau === bloodType && b.rhFactor === rhFactor,
    ).length;
    if (available === 0) {
      setError(`Kho máu hiện không còn túi ${bloodType}${rhFactor} khả dụng.`);
      return;
    }

    const key = `${bloodType}${rhFactor}`;
    const existing = dispatchCart.find((item) => item.id === key);
    if (specificBagId && existing?.selectedBagIds?.includes(specificBagId)) {
      return;
    }

    const nextUnits = (existing?.unitsNeeded ?? 0) + unitsToAdd;
    if (nextUnits > available) {
      setError(
        `Nhóm máu ${key} chỉ còn ${available} túi trong kho (đang chọn tổng ${nextUnits} túi).`,
      );
      return;
    }

    setDispatchCart((prev) => {
      const found = prev.find((item) => item.id === key);
      if (found) {
        const nextSelected = specificBagId
          ? [...(found.selectedBagIds ?? []), specificBagId]
          : found.selectedBagIds;
        return prev.map((item) =>
          item.id === key
            ? { ...item, unitsNeeded: nextUnits, selectedBagIds: nextSelected }
            : item,
        );
      }
      return [
        ...prev,
        {
          id: key,
          bloodType,
          rhFactor,
          unitsNeeded: unitsToAdd,
          selectedBagIds: specificBagId ? [specificBagId] : undefined,
        },
      ];
    });
  };

  const handleStartEditCartItem = (item: DispatchCartItem) => {
    setEditingCartId(item.id);
    setEditCartBlood(item.bloodType);
    setEditCartRh(item.rhFactor);
    setEditCartUnits(item.unitsNeeded);
  };

  const handleSaveCartItemEdit = (oldId: string) => {
    setError(null);
    const available = inStockBags.filter(
      (b) => b.nhomMau === editCartBlood && b.rhFactor === editCartRh,
    ).length;
    const newKey = `${editCartBlood}${editCartRh}`;
    const otherSameGroup = dispatchCart.find((i) => i.id === newKey && i.id !== oldId);
    const mergedUnits = editCartUnits + (otherSameGroup?.unitsNeeded ?? 0);

    if (editCartUnits < 1 || mergedUnits > available) {
      setError(
        `Nhóm ${newKey} chỉ còn ${available} túi đạt chuẩn trong kho (yêu cầu: ${mergedUnits} túi).`,
      );
      return;
    }

    setDispatchCart((prev) => {
      const oldItem = prev.find((i) => i.id === oldId);
      const preservedIds =
        oldId === newKey
          ? (oldItem?.selectedBagIds ?? []).slice(0, mergedUnits)
          : undefined;
      const withoutTarget = prev.filter((i) => i.id !== oldId && i.id !== newKey);
      return [
        ...withoutTarget,
        {
          id: newKey,
          bloodType: editCartBlood,
          rhFactor: editCartRh,
          unitsNeeded: mergedUnits,
          selectedBagIds: preservedIds,
        },
      ];
    });
    setEditingCartId(null);
  };

  const handleRemoveCartItem = (id: string) => {
    setDispatchCart((prev) => prev.filter((item) => item.id !== id));
    if (editingCartId === id) setEditingCartId(null);
  };

  const handleDispatch = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const itemsToSend =
      dispatchCart.length > 0
        ? dispatchCart.map(({ bloodType, rhFactor, unitsNeeded }) => ({
            bloodType,
            rhFactor,
            unitsNeeded,
          }))
        : [{ bloodType: dispBlood, rhFactor: dispRh, unitsNeeded: Number(dispUnits) }];

    try {
      await apiRequest('/api/v1/hospital/dispatch', {
        method: 'POST',
        body: {
          hospitalId: dispHospitalId.trim(),
          items: itemsToSend,
          bienSoXe: bienSoXe.trim(),
          taiXeHotline: taiXeHotline.replace(/[^0-9]/g, '').trim(),
          emergencyRequestId: dispEmergencyId.trim() || undefined,
        },
      });
      const targetHosp = hospitals.find((h) => sameHospitalId(h.id, dispHospitalId));
      const summary = itemsToSend
        .map((item) => `${item.unitsNeeded} túi ${item.bloodType}${item.rhFactor}`)
        .join(', ');
      setNotice(
        `Đã xuất kho điều phối thành công (${summary}) chuyển giao cho ${
          targetHosp?.tenBenhVien || 'Bệnh viện'
        }! Kho máu và Bệnh viện đã được đồng bộ thời gian thực.`,
      );
      setDispatchCart([]);
      setEditingCartId(null);
      setDispEmergencyId('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xuất kho FEFO thất bại');
    }
  };

  const openEditDispatchModal = (dispatch: DispatchItem) => {
    setEditDispError(null);
    setEditingDispatch(dispatch);
    setEditDispHospitalId(dispatch.hospitalId.toLowerCase());
    setEditDispBienSoXe(dispatch.bienSoXe);
    setEditDispHotline(dispatch.taiXeHotline);
    setEditDispItems(parseDispatchBloodItems(dispatch.nhomMauList));
  };

  const getEditableMaxForGroup = (bloodType: BloodType, rhFactor: RhFactor): number => {
    const inStockCount = inStockBags.filter(
      (b) => b.nhomMau === bloodType && b.rhFactor === rhFactor,
    ).length;
    const heldByEditingDispatch = editingDispatch
      ? parseDispatchBloodItems(editingDispatch.nhomMauList).find(
          (i) => i.bloodType === bloodType && i.rhFactor === rhFactor,
        )?.unitsNeeded ?? 0
      : 0;
    return inStockCount + heldByEditingDispatch;
  };

  const handleAddItemInEditModal = () => {
    setEditDispError(null);
    const key = `${editDispNewBlood}${editDispNewRh}`;
    const maxAvail = getEditableMaxForGroup(editDispNewBlood, editDispNewRh);
    const existing = editDispItems.find((i) => i.id === key);
    const nextUnits = (existing?.unitsNeeded ?? 0) + editDispNewUnits;
    if (nextUnits > maxAvail) {
      setEditDispError(
        `Nhóm ${key} chỉ đủ tối đa ${maxAvail} túi (Kho sẵn có + túi trên chuyến hiện tại).`,
      );
      return;
    }
    setEditDispItems((prev) =>
      existing
        ? prev.map((i) => (i.id === key ? { ...i, unitsNeeded: nextUnits } : i))
        : [
            ...prev,
            {
              id: key,
              bloodType: editDispNewBlood,
              rhFactor: editDispNewRh,
              unitsNeeded: editDispNewUnits,
            },
          ],
    );
  };

  const handleSaveEditDispatch = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDispatch) return;
    if (editDispItems.length === 0) {
      setEditDispError('Chuyến điều phối phải có ít nhất 1 mục máu.');
      return;
    }
    setEditDispError(null);
    setSavingDispEdit(true);
    try {
      await apiRequest(`/api/v1/hospital/dispatches/${editingDispatch.id}`, {
        method: 'PUT',
        body: {
          hospitalId: editDispHospitalId.trim(),
          bienSoXe: editDispBienSoXe.trim(),
          taiXeHotline: editDispHotline.replace(/[^0-9]/g, '').trim(),
          items: editDispItems.map(({ bloodType, rhFactor, unitsNeeded }) => ({
            bloodType,
            rhFactor,
            unitsNeeded,
          })),
        },
      });
      setNotice(
        `Đã cập nhật chuyến ${editingDispatch.id.slice(0, 8).toUpperCase()} và đồng bộ lại Kho máu!`,
      );
      setEditingDispatch(null);
      await loadData();
    } catch (err) {
      setEditDispError(
        err instanceof ApiClientError ? err.message : 'Cập nhật chuyến điều phối thất bại',
      );
    } finally {
      setSavingDispEdit(false);
    }
  };

  const handleDeleteDispatch = async () => {
    if (!deletingDispatch) return;
    setError(null);
    setNotice(null);
    setDeletingDisp(true);
    try {
      const res = await apiRequest<{ releasedBags: Array<{ maVachTuiMau: string }> }>(
        `/api/v1/hospital/dispatches/${deletingDispatch.id}`,
        { method: 'DELETE' },
      );
      setNotice(
        `Đã xóa chuyến ${deletingDispatch.id.slice(0, 8).toUpperCase()} và hoàn trả ${
          res.data.releasedBags.length
        } túi máu về lại Kho máu trung tâm.`,
      );
      setDeletingDispatch(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xóa chuyến điều phối thất bại');
      setDeletingDispatch(null);
    }
  };

  const handlePrepareSosDispatch = (emergency: EmergencyRequestRecord) => {
    setDispEmergencyId(emergency.id);
    setDispHospitalId(emergency.hospitalId);
    setDispBlood(emergency.nhomMauCan);
    setDispRh(emergency.rhFactor);
    setDispUnits(emergency.soLuongTui);
    document.getElementById('hospital-dispatch-form')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleVerifyReceive = async (e: FormEvent) => {
    e.preventDefault();
    if (bagDetail && bagDetail.trangThai !== 'IN_TRANSIT') {
      return;
    }
    setError(null);
    setNotice(null);
    setIsSubmittingReceive(true);
    try {
      const res = await apiRequest<{
        bagId: string;
        maVachTuiMau: string;
        nhomMau: BloodType;
        rhFactor: RhFactor;
        theTich: number;
        trangThai: string;
        tenBenhVien: string;
        thoiGianTiepNhan: string;
        receiverEmail: string;
      }>('/api/v1/hospital/verify-and-receive', {
        method: 'POST',
        body: {
          bagCode: receiveBagCode.trim(),
          temperatureRecorded: Number(tempRecorded),
          hospitalId: selectedHospitalId || undefined,
          nhomMauXacNhan: xacNhanNhomMau,
          rhFactorXacNhan: xacNhanRh,
        },
      });
      setLastReceipt(res.data);
      setNotice(
        `Đã xác nhận tiếp nhận túi máu ${res.data.maVachTuiMau} tại ${res.data.tenBenhVien} thành công!`,
      );
      await loadData();
      void lookupBag(receiveBagCode.trim());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xác nhận nhập kho thất bại');
    } finally {
      setIsSubmittingReceive(false);
    }
  };

  const handleDirectReceive = async (bagCode: string, temp = 4.0) => {
    setError(null);
    setNotice(null);
    setIsSubmittingReceive(true);
    const targetBag = activeBags.find((b) => b.maVachTuiMau === bagCode);
    try {
      const res = await apiRequest<{
        bagId: string;
        maVachTuiMau: string;
        nhomMau: BloodType;
        rhFactor: RhFactor;
        theTich: number;
        trangThai: string;
        tenBenhVien: string;
        thoiGianTiepNhan: string;
        receiverEmail: string;
      }>('/api/v1/hospital/verify-and-receive', {
        method: 'POST',
        body: {
          bagCode: bagCode.trim(),
          temperatureRecorded: temp,
          hospitalId: selectedHospitalId || undefined,
          nhomMauXacNhan: targetBag?.nhomMau,
          rhFactorXacNhan: targetBag?.rhFactor,
        },
      });
      setLastReceipt(res.data);
      setNotice(
        `Đã tiếp nhận thành công túi máu ${res.data.maVachTuiMau} vào Kho Bệnh viện ${res.data.tenBenhVien}!`,
      );
      setReceiveBagCode('');
      await loadData();
      void lookupBag(bagCode.trim());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Xác nhận nhập kho thất bại');
    } finally {
      setIsSubmittingReceive(false);
    }
  };

  const inStockBags = useMemo(
    () =>
      activeBags
        .filter((b) => b.trangThai === 'IN_STOCK')
        .sort((a, b) => (a.ngayHetHan || '').localeCompare(b.ngayHetHan || '')),
    [activeBags],
  );
  const dispatchHospitals = hospitals.filter(
    (hospital) => DISPATCH_HOSPITAL_IDS.has(hospital.id.toLowerCase()),
  );
  const inTransitBags = activeBags.filter((b) => {
    if (b.trangThai !== 'IN_TRANSIT') return false;
    // Bệnh viện chỉ xem túi máu trên đường chuyển đến viện mình
    if (isHospitalStaff && user?.hospitalId) {
      return sameHospitalId(b.destinationHospitalId, user.hospitalId);
    }
    return true;
  });
  // Thống kê tồn kho FEFO theo từng nhóm máu
  const bloodGroupStats = useMemo(() => {
    const list: Array<{ blood: BloodType; rh: RhFactor; key: string; count: number; totalMl: number }> = [
      { blood: 'O', rh: '+', key: 'O+', count: 0, totalMl: 0 },
      { blood: 'O', rh: '-', key: 'O-', count: 0, totalMl: 0 },
      { blood: 'A', rh: '+', key: 'A+', count: 0, totalMl: 0 },
      { blood: 'A', rh: '-', key: 'A-', count: 0, totalMl: 0 },
      { blood: 'B', rh: '+', key: 'B+', count: 0, totalMl: 0 },
      { blood: 'B', rh: '-', key: 'B-', count: 0, totalMl: 0 },
      { blood: 'AB', rh: '+', key: 'AB+', count: 0, totalMl: 0 },
      { blood: 'AB', rh: '-', key: 'AB-', count: 0, totalMl: 0 },
    ];
    for (const bag of inStockBags) {
      const match = list.find((item) => item.blood === bag.nhomMau && item.rh === bag.rhFactor);
      if (match) {
        match.count += 1;
        match.totalMl += bag.theTich || 0;
      }
    }
    return list;
  }, [inStockBags]);

  // Kiểm tra tồn kho & số lượng còn lại sau khi xuất (tính cả danh sách mục máu đang chọn)
  const reservedAllocation = useMemo(() => {
    const ids = new Set<string>();
    const mlByGroup = new Map<string, number>();
    const bagsByGroup = new Map<string, typeof inStockBags>();
    for (const item of dispatchCart) {
      const groupBags = inStockBags.filter(
        (b) => b.nhomMau === item.bloodType && b.rhFactor === item.rhFactor,
      );
      const explicitIds = item.selectedBagIds ?? [];
      const explicitBags = explicitIds
        .map((id) => groupBags.find((b) => b.id === id))
        .filter((b): b is (typeof inStockBags)[number] => Boolean(b));
      const explicitIdSet = new Set(explicitBags.map((b) => b.id));
      const remainingNeeded = Math.max(0, item.unitsNeeded - explicitBags.length);
      const fefoFill = groupBags
        .filter((b) => !explicitIdSet.has(b.id))
        .slice(0, remainingNeeded);
      const matching = [...explicitBags, ...fefoFill].slice(0, item.unitsNeeded);

      let mlSum = 0;
      for (const bag of matching) {
        ids.add(bag.id);
        mlSum += bag.theTich || 0;
      }
      mlByGroup.set(item.id, mlSum);
      bagsByGroup.set(item.id, matching);
    }
    return { ids, mlByGroup, bagsByGroup };
  }, [dispatchCart, inStockBags]);

  const selectedGroupStock = inStockBags.filter(
    (b) => b.nhomMau === dispBlood && b.rhFactor === dispRh,
  );
  const displayedStockBags = bagFilterBySelectedGroup ? selectedGroupStock : inStockBags;
  const cartTotalUnits = dispatchCart.reduce((sum, item) => sum + item.unitsNeeded, 0);
  const remainingTotalStock = Math.max(0, inStockBags.length - cartTotalUnits);
  const effectiveDispatchUnits = dispatchCart.length > 0 ? cartTotalUnits : dispUnits;
  const availableDispUnits = selectedGroupStock.length;
  const selectedInCartUnits =
    dispatchCart.find((c) => c.id === `${dispBlood}${dispRh}`)?.unitsNeeded ?? 0;
  const selectedRemainingAfterCart = Math.max(0, availableDispUnits - selectedInCartUnits);
  const selectedRemainingMlAfterCart = Math.max(
    0,
    selectedGroupStock.reduce((acc, b) => acc + (b.theTich || 0), 0) -
      (reservedAllocation.mlByGroup.get(`${dispBlood}${dispRh}`) ?? 0),
  );
  const remainingDispUnits =
    dispatchCart.length > 0
      ? selectedRemainingAfterCart
      : Math.max(0, availableDispUnits - dispUnits);
  const isOverDispUnits =
    dispatchCart.length > 0
      ? dispatchCart.some((item) => {
          const avail = inStockBags.filter(
            (b) => b.nhomMau === item.bloodType && b.rhFactor === item.rhFactor,
          ).length;
          return item.unitsNeeded > avail || item.unitsNeeded < 1;
        })
      : dispUnits > availableDispUnits || availableDispUnits === 0;

  const isBloodMatch =
    !bagDetail ||
    (xacNhanNhomMau === bagDetail.nhomMau && xacNhanRh === bagDetail.rhFactor);
  const isBagAlreadyReceived = bagDetail?.trangThai === 'HOSPITAL_RECEIVED';
  const isBagNotReceivable = bagDetail !== null && bagDetail.trangThai !== 'IN_TRANSIT';

  const currentHospitalName =
    hospitalProfile?.tenBenhVien ||
    hospitals.find((h) => h.id === user?.hospitalId)?.tenBenhVien ||
    '';

  const dispatchHospitalOptions = useMemo(
    () =>
      Array.from(
        new Map(
          dispatches.map((dispatch) => [
            dispatch.hospitalId,
            dispatch.tenBenhVien || dispatch.hospitalId,
          ]),
        ),
        ([id, name]) => ({ id, name }),
      ),
    [dispatches],
  );
  const dispatchBloodGroupOptions = useMemo(
    () =>
      Array.from(
        new Set(
          dispatches.flatMap((dispatch) =>
            (dispatch.nhomMauList ?? '')
              .split(',')
              .map((group) => group.trim())
              .filter(Boolean),
          ),
        ),
      ).sort(),
    [dispatches],
  );
  const matchingDispatches = useMemo(() => {
    const query = dispatchSearch.trim().toLowerCase();
    return dispatches.filter((dispatch) => {
      const searchableText = [
        dispatch.id,
        dispatch.tenBenhVien,
        dispatch.tenBenhVienXuat,
        dispatch.nhomMauList,
        dispatch.maVachTuiMauList,
        dispatch.bienSoXe,
        dispatch.taiXeHotline,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      const bloodGroups = (dispatch.nhomMauList ?? '')
        .split(',')
        .map((group) => group.trim());

      return (
        (!query || searchableText.includes(query)) &&
        (!dispatchHospitalFilter || dispatch.hospitalId === dispatchHospitalFilter) &&
        (!dispatchBloodGroupFilter || bloodGroups.includes(dispatchBloodGroupFilter))
      );
    });
  }, [dispatches, dispatchSearch, dispatchHospitalFilter, dispatchBloodGroupFilter]);

  const inTransitDispatchesCount = useMemo(
    () =>
      matchingDispatches.filter(
        (d) => d.trangThaiGiao === 'IN_TRANSIT' || d.trangThaiGiao === 'PARTIAL_RECEIVED',
      ).length,
    [matchingDispatches],
  );
  const deliveredDispatchesCount = useMemo(
    () => matchingDispatches.filter((d) => d.trangThaiGiao === 'DELIVERED').length,
    [matchingDispatches],
  );
  const filteredDispatches = useMemo(
    () =>
      matchingDispatches.filter((d) => {
        if (dispatchFilterTab === 'IN_TRANSIT') {
          return d.trangThaiGiao === 'IN_TRANSIT' || d.trangThaiGiao === 'PARTIAL_RECEIVED';
        }
        if (dispatchFilterTab === 'DELIVERED') return d.trangThaiGiao === 'DELIVERED';
        return true;
      }),
    [matchingDispatches, dispatchFilterTab],
  );
  const dispatchPageCount = Math.max(1, Math.ceil(filteredDispatches.length / BAG_LIST_PAGE_SIZE));
  const paginatedDispatches = useMemo(
    () =>
      filteredDispatches.slice(
        (dispatchPage - 1) * BAG_LIST_PAGE_SIZE,
        dispatchPage * BAG_LIST_PAGE_SIZE,
      ),
    [filteredDispatches, dispatchPage],
  );

  const renderDispatchReceiveActions = (dispatchId: string) => {
    if (!canHospitalReceive) return null;
    const pendingBags = inTransitBags.filter(
      (bag) => bag.dispatchId?.toLowerCase() === dispatchId.toLowerCase(),
    );
    if (pendingBags.length === 0) return null;

    return (
      <div className="mt-2 space-y-2 border-t border-amber-200 pt-2">
        <div className="font-bold text-amber-900">Túi đang chờ bệnh viện xác nhận:</div>
        {pendingBags.map((bag) => (
          <div
            key={bag.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 p-2"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-slate-900">{bag.maVachTuiMau}</span>
              <BloodGroupPill group={bag.nhomMau} rh={bag.rhFactor} />
            </div>
            <div className="flex flex-wrap justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setReceiveBagCode(bag.maVachTuiMau);
                  void lookupBag(bag.maVachTuiMau);
                  const el = document.getElementById('hospital-reception-section');
                  if (el) el.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                <QrCode className="h-3.5 w-3.5 text-sky-400" />
                Sàng lọc &amp; Đối soát
              </button>
              <button
                type="button"
                disabled={isSubmittingReceive}
                onClick={() => void handleDirectReceive(bag.maVachTuiMau, 4.0)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Nhận nhanh (4.0°C)
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  useEffect(() => {
    if (dispatchPage > dispatchPageCount) setDispatchPage(dispatchPageCount);
  }, [dispatchPage, dispatchPageCount]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Ambulance className="h-6 w-6 text-rose-600" />
            {isRedCrossStaff
              ? 'Nhân viên y tế / Hội chữ thập đỏ — Điều phối chuyển túi máu cho Bệnh viện'
              : isHospitalStaff
              ? `Bệnh viện — Tiếp nhận & Quản lý kho máu ${currentHospitalName ? `(${currentHospitalName})` : ''}`
              : 'Điều phối Bệnh viện'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isRedCrossStaff
              ? 'Sau khi hiến máu, điều phối chuyển giao túi máu cho các bệnh viện đối tác tiếp nhận và bảo quản theo quy chuẩn'
              : isHospitalStaff
              ? 'Tiếp nhận túi máu từ xe 115 vào kho máu bệnh viện và kiểm tra bảo quản'
              : 'Điều phối túi máu sau hiến và quét QR xác nhận bệnh viện tiếp nhận'}
          </p>
        </div>

        {!isHospitalStaff && (
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới
          </button>
        )}
      </div>

      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* THÔNG BÁO BỆNH VIỆN ĐÃ TIẾP NHẬN THÀNH CÔNG (DÀNH CHO HỘI CHỮ THẬP ĐỎ) */}
      {liveReceiptNotice && (
        <div className="rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 shadow-md flex items-start justify-between gap-4 animate-in slide-in-from-top-2">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-600 text-white p-2.5 shadow-sm shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-emerald-950 text-sm">
                  BỆNH VIỆN ĐÃ TIẾP NHẬN THÀNH CÔNG VÀO KHO
                </span>
                <Badge tone="emerald">COMPLETED</Badge>
              </div>
              <p className="text-xs text-emerald-900 mt-1 leading-relaxed">
                Bệnh viện <strong>{liveReceiptNotice.tenBenhVien}</strong> đã quét mã QR đối soát và tiếp nhận thành công túi máu{' '}
                <strong className="font-mono text-slate-900 bg-white border border-slate-200 px-1 rounded">{liveReceiptNotice.maVachTuiMau}</strong>{' '}
                (nhóm <strong className="text-rose-700 font-bold">{liveReceiptNotice.nhomMau}{liveReceiptNotice.rhFactor}</strong>) vào kho bảo quản bệnh viện.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveReceiptNotice(null)}
            className="text-emerald-800 hover:text-emerald-950 text-sm font-bold p-1 cursor-pointer"
            title="Đóng thông báo"
          >
            ✕
          </button>
        </div>
      )}

      {/* Section: QR Scanner & Reception Tool - CHỈ BỆNH VIỆN / ADMIN THẤY */}
      {canHospitalReceive && (
        <Card id="hospital-reception-section" className="p-5 border-emerald-200 bg-gradient-to-br from-emerald-50/30 to-white shadow-sm">
        <div className="flex items-center justify-between border-b border-emerald-100 pb-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-emerald-100 p-2.5 text-emerald-700">
              <QrCode className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Sàng Lọc, Đối Soát Nhóm Máu &amp; Tiếp Nhận Vào Kho Máu Bệnh Viện
              </h2>
              <p className="text-xs text-slate-500">
                Nhân viên tại bệnh viện sàng lọc, đối soát nhóm máu đối chứng theo quy định Bộ Y tế và xác nhận nhập túi máu vào kho bảo quản
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
            Khép kín vòng lặp hiến máu
          </span>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Left Form: Scan / Barcode Input */}
          <form onSubmit={handleVerifyReceive} className="space-y-3.5">
            <div>
              <label className="text-xs font-bold text-slate-800 mb-1 flex items-center justify-between">
                <span>Mã túi máu / Quét mã QR *</span>
                <span className="text-[11px] text-slate-400 font-normal">
                  Định dạng: BAG-2026-XXXXXX
                </span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={receiveBagCode}
                  onChange={(e) => {
                    const val = e.target.value.toUpperCase();
                    setReceiveBagCode(val);
                    void lookupBag(val);
                  }}
                  placeholder="Nhập hoặc quét mã QR (VD: BAG-2026-000028)"
                  className="w-full rounded-xl border border-slate-300 pl-3 pr-24 py-2.5 text-sm font-mono font-bold tracking-wide text-slate-900 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 bg-white"
                />
                <button
                  type="button"
                  onClick={() => void lookupBag(receiveBagCode)}
                  className="absolute right-1.5 top-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  {isLoadingLookup ? 'Đang tra...' : 'Tra cứu'}
                </button>
              </div>
            </div>

            {isBagAlreadyReceived && bagDetail ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 space-y-2.5 text-xs text-emerald-900">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                  Túi máu này đã được xác nhận sàng lọc &amp; nhập kho bệnh viện
                </div>
                <p className="leading-relaxed text-emerald-900/90">
                  Túi <strong className="font-mono">{bagDetail.maVachTuiMau}</strong> đã hoàn tất
                  bàn giao tại{' '}
                  <strong>
                    {bagDetail.receivedHospitalName ||
                      bagDetail.destinationHospitalName ||
                      'Bệnh viện tiếp nhận'}
                  </strong>
                  . Không thể xác nhận nhập kho lại lần thứ hai.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setReceiveBagCode('');
                    setBagDetail(null);
                    setLastReceipt(null);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  Quét / Tra cứu túi máu khác
                </button>
              </div>
            ) : isBagNotReceivable && bagDetail ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-2 text-xs text-amber-900">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
                  <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
                  Túi máu chưa ở trạng thái Đang vận chuyển ({bagDetail.trangThai})
                </div>
                <p className="leading-relaxed">
                  Chỉ có thể xác nhận nhập kho đối với túi máu đang được Hội Chữ thập đỏ xuất xe
                  115 chuyển tới bệnh viện (<strong>IN_TRANSIT</strong>).
                </p>
              </div>
            ) : (
              <>
                {/* Destination Hospital */}
                <div>
                  <label className="text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                    <Building2 className="h-4 w-4 text-emerald-600" />
                    Bệnh viện tiếp nhận túi máu *
                  </label>
                  {user?.hospitalId ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800">
                      {hospitals.find((h) => h.id === user.hospitalId)?.tenBenhVien ||
                        'Bệnh viện của tài khoản đang đăng nhập'}
                    </div>
                  ) : (
                    <select
                      value={selectedHospitalId}
                      onChange={(e) => setSelectedHospitalId(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-medium focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                      required
                    >
                      {hospitals.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.tenBenhVien} ({h.diaChi})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Temperature & Confirmation Details */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <Thermometer className="h-4 w-4 text-blue-500" />
                      Nhiệt độ bảo quản (°C) *
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={tempRecorded}
                      onChange={(e) => setTempRecorded(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-emerald-600" />
                      Người xác nhận
                    </label>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 truncate">
                      {user?.email}
                    </div>
                  </div>
                </div>

                {/* Blood Type Verification by Hospital Staff */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Droplets className="h-4 w-4 text-rose-600" />
                      Xác nhận nhóm máu đối chứng tại Bệnh viện *
                    </label>
                    <span className="text-[10px] text-slate-500 font-medium">Bắt buộc theo TT 26/2013</span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                        Nhóm máu đối chứng
                      </label>
                      <select
                        value={xacNhanNhomMau}
                        onChange={(e) => setXacNhanNhomMau(e.target.value as BloodType)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-bold"
                      >
                        <option value="O">Nhóm O</option>
                        <option value="A">Nhóm A</option>
                        <option value="B">Nhóm B</option>
                        <option value="AB">Nhóm AB</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-600 mb-1 block">
                        Yếu tố Rh đối chứng
                      </label>
                      <select
                        value={xacNhanRh}
                        onChange={(e) => setXacNhanRh(e.target.value as RhFactor)}
                        className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white font-bold"
                      >
                        <option value="+">Rh+ (Dương tính)</option>
                        <option value="-">Rh- (Âm tính - Hiếm)</option>
                      </select>
                    </div>
                  </div>

                  {bagDetail && (
                    <div
                      className={`rounded-lg px-3 py-2 text-xs font-semibold flex items-center gap-2 ${
                        isBloodMatch
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-rose-100 text-rose-800 border border-rose-300'
                      }`}
                    >
                      {isBloodMatch ? (
                        <>
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                          <span>
                            ✓ Nhóm máu đối chứng ({xacNhanNhomMau}{xacNhanRh}) khớp 100% với nhãn túi máu ({bagDetail.nhomMau}{bagDetail.rhFactor}). Đạt yêu cầu tiếp nhận.
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                          <span>
                            ❌ CẢNH BÁO: Nhóm máu đối chứng ({xacNhanNhomMau}{xacNhanRh}) KHÁC với hồ sơ túi máu ({bagDetail.nhomMau}{bagDetail.rhFactor})! Không được phép nhập kho!
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingReceive || !receiveBagCode.trim() || !isBloodMatch}
                  className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white hover:bg-emerald-700 cursor-pointer shadow-md transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {isSubmittingReceive
                    ? 'Đang xác nhận...'
                    : 'Xác nhận kết quả sàng lọc & Nhập vào kho máu viện'}
                </button>
              </>
            )}
          </form>

          {/* Right Preview & Live Status */}
          <div className="flex flex-col justify-between">
            {bagDetail ? (
              <div
                className={`p-4 rounded-2xl border ${
                  bagDetail.trangThai === 'HOSPITAL_RECEIVED'
                    ? 'border-emerald-300 bg-emerald-50/60'
                    : 'border-slate-200 bg-white'
                } space-y-3 shadow-2xs`}
              >
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-base font-black text-slate-900">
                      {bagDetail.maVachTuiMau}
                    </span>
                    <BloodGroupPill group={bagDetail.nhomMau} rh={bagDetail.rhFactor} />
                  </div>
                  <Badge
                    tone={
                      bagDetail.trangThai === 'HOSPITAL_RECEIVED'
                        ? 'emerald'
                        : bagDetail.trangThai === 'IN_TRANSIT'
                          ? 'amber'
                          : 'blue'
                    }
                  >
                    {bagDetail.trangThai}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Thể tích:</span>
                    <strong className="text-slate-900">{bagDetail.theTich} ml</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Hạn dùng (FEFO):</span>
                    <strong className="text-rose-600">
                      {bagDetail.ngayHetHan ? bagDetail.ngayHetHan.slice(0, 10) : '—'} (còn {bagDetail.daysRemaining} ngày)
                    </strong>
                  </div>
                </div>

                {bagDetail.trangThai === 'HOSPITAL_RECEIVED' ? (
                  <div className="p-3 bg-white rounded-xl border border-emerald-200 text-xs space-y-1.5">
                    <div className="font-bold text-emerald-800 flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      ĐÃ TIẾP NHẬN THÀNH CÔNG TẠI BỆNH VIỆN
                    </div>
                    <div className="grid grid-cols-1 gap-1 text-slate-600">
                      <div>
                        • <strong>Bệnh viện tiếp nhận:</strong>{' '}
                        {bagDetail.receivedHospitalName ||
                          bagDetail.destinationHospitalName ||
                          'Bệnh viện đối tác'}
                      </div>
                      <div>
                        • <strong>Thời gian xác nhận:</strong>{' '}
                        {formatDateTimeVi(bagDetail.thoiGianTiepNhan)}
                      </div>
                      <div>
                        • <strong>Người xác nhận:</strong> {bagDetail.receiverEmail || 'Bác sĩ trực viện'}
                      </div>
                      <div>
                        • <strong>Nhiệt độ ghi nhận:</strong> {bagDetail.nhietDoGhiNhan ?? 4.0}°C
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
                    <p className="font-semibold text-slate-800">Thông tin xuất điều phối:</p>
                    <p>• Bệnh viện đích: {bagDetail.destinationHospitalName || 'Chưa điều phối cố định'}</p>
                    {bagDetail.bienSoXe && (
                      <p>
                        • Vận chuyển: Xe 115 ({bagDetail.bienSoXe}) • Tài xế: {bagDetail.taiXeHotline}
                      </p>
                    )}
                    {bagDetail.trangThai === 'IN_TRANSIT' ? (
                      <p className="text-amber-700 font-medium">
                        → Nhấn "Xác nhận kết quả sàng lọc &amp; Nhập vào kho máu viện" để hoàn tất tiếp nhận.
                      </p>
                    ) : (
                      <p className="text-slate-500 font-medium">
                        • Túi máu hiện đang ở trạng thái <strong>{bagDetail.trangThai}</strong>, chưa trên xe vận chuyển tới bệnh viện.
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-dashed border-slate-200 rounded-2xl p-6 text-center text-slate-400 flex flex-col items-center justify-center gap-2 h-full bg-slate-50/50">
                <Search className="h-8 w-8 text-slate-300" />
                <p className="font-medium text-slate-600 text-sm">Chưa quét mã túi máu</p>
                <p className="text-xs text-slate-400 max-w-[240px]">
                  Nhập mã vạch hoặc bấm "Xem mã QR" từ trang Kho máu &amp; FEFO để tự động điền và xác nhận tiếp nhận.
                </p>
              </div>
            )}

            {/* Success Receipt Note */}
            {lastReceipt && (
              <div className="mt-3 p-3 bg-emerald-100/70 border border-emerald-300 rounded-xl text-xs text-emerald-900 space-y-1 animate-in fade-in">
                <div className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                  Xác nhận thành công biên bản bàn giao:
                </div>
                <div className="text-[11px] text-emerald-800">
                  Túi <strong>{lastReceipt.maVachTuiMau}</strong> đã giao đến{' '}
                  <strong>{lastReceipt.tenBenhVien}</strong> lúc{' '}
                  {formatTimeVi(lastReceipt.thoiGianTiepNhan)} ngày{' '}
                  {formatDateVi(lastReceipt.thoiGianTiepNhan)} bởi{' '}
                  <strong>{lastReceipt.receiverEmail}</strong>. Hệ thống đã tự động kích hoạt thông báo và gửi thư cảm ơn người hiến máu!
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>
      )}

      {/* Central Dispatch Form */}
      <div className="grid lg:grid-cols-2 gap-6">
        {canDispatchToHospital && (
          <Card id="hospital-dispatch-form" className="p-5 border-sky-200 bg-white shadow-sm lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 mb-4">
              <div>
                <h2 className="font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
                  <Truck className="h-5 w-5 text-sky-600" />
                  Điều phối chuyển túi máu
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sau khi hiến máu, điều phối chuyển giao túi máu cho các bệnh viện đối tác tiếp nhận và bảo quản theo nguyên tắc FEFO (cận hạn xuất trước)
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200">
                Túi máu sẵn sàng điều phối: {remainingTotalStock} túi
                {cartTotalUnits > 0 ? ` (tổng kho ${inStockBags.length} - đang chọn ${cartTotalUnits})` : ''}
              </span>
            </div>

            {/* DANH SÁCH TÚI MÁU TRONG KHO TRUNG TÂM SẴN SÀNG ĐIỀU PHỐI */}
            {inStockBags.length > 0 && (
              <div className="mb-5 rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <Droplets className="h-4 w-4 text-rose-600" />
                    Tồn kho sẵn sàng điều phối tại Kho Trung Tâm Hội Chữ Thập Đỏ ({remainingTotalStock} túi
                    {cartTotalUnits > 0 ? ` / ${inStockBags.length} túi` : ''}):
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    Tồn kho tự trừ tạm theo các mục đang chọn bên dưới (FEFO)
                  </span>
                </div>

                {/* BẢNG TỔNG HỢP SỐ LƯỢNG TỒN KHO 8 NHÓM MÁU */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {bloodGroupStats.map((item) => {
                    const isSelected = dispBlood === item.blood && dispRh === item.rh;
                    const inCartUnits = dispatchCart.find((c) => c.id === item.key)?.unitsNeeded ?? 0;
                    const remainCount = Math.max(0, item.count - inCartUnits);
                    const reservedMl = reservedAllocation.mlByGroup.get(item.key) ?? 0;
                    const remainMl = Math.max(0, item.totalMl - reservedMl);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setDispBlood(item.blood);
                          setDispRh(item.rh);
                          setDispUnits(1);
                          setBagFilterBySelectedGroup(true);
                        }}
                        className={`relative rounded-xl p-2.5 text-center transition cursor-pointer border ${
                          isSelected
                            ? 'bg-sky-600 text-white border-sky-700 shadow-sm ring-2 ring-sky-300'
                            : remainCount > 0
                              ? 'bg-white hover:bg-sky-50 text-slate-800 border-slate-200 shadow-2xs'
                              : 'bg-slate-50/60 text-slate-400 border-slate-100 opacity-70'
                        }`}
                        title={`Bấm để xem và chọn xuất nhóm máu ${item.key}`}
                      >
                        {inCartUnits > 0 && (
                          <span className="absolute -top-2 -right-1 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white shadow-xs">
                            -{inCartUnits}
                          </span>
                        )}
                        <div className="font-black text-sm">
                          {item.key}
                        </div>
                        <div className={`text-xs font-extrabold mt-0.5 ${isSelected ? 'text-white' : remainCount > 0 ? 'text-sky-700' : 'text-slate-400'}`}>
                          {remainCount} túi
                        </div>
                        <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-sky-100' : 'text-slate-400'}`}>
                          {remainMl.toLocaleString('vi-VN')}ml
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600 pt-1 border-t border-sky-100">
                  <div className="flex items-center gap-2">
                    <span>
                      {bagFilterBySelectedGroup
                        ? `Túi máu nhóm ${dispBlood}${dispRh} theo thứ tự FEFO (còn ${selectedRemainingAfterCart}/${selectedGroupStock.length} túi):`
                        : `Tất cả túi máu FEFO trong kho (còn ${remainingTotalStock}/${inStockBags.length} túi):`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBagFilterBySelectedGroup((v) => !v)}
                      className="rounded-lg border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-bold text-sky-700 hover:bg-sky-50 cursor-pointer"
                    >
                      {bagFilterBySelectedGroup
                        ? `Xem tất cả (${inStockBags.length})`
                        : `Chỉ lọc nhóm ${dispBlood}${dispRh} (${selectedGroupStock.length})`}
                    </button>
                  </div>
                  <span>
                    Kho nhóm {dispBlood}{dispRh}: <strong className="text-slate-900">{availableDispUnits} túi</strong>{' '}
                    (sau xuất còn: <strong className="text-sky-700">{remainingDispUnits} túi</strong>)
                  </span>
                </div>

                {displayedStockBags.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-sky-200 bg-white/80 p-4 text-center text-xs text-slate-500">
                    Không còn túi máu nhóm <strong>{dispBlood}{dispRh}</strong> khả dụng trong kho trung tâm.
                  </div>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-56 overflow-y-auto pr-1">
                    {displayedStockBags.map((bag) => {
                      const isReserved = reservedAllocation.ids.has(bag.id);
                      const groupFull =
                        (dispatchCart.find((c) => c.id === `${bag.nhomMau}${bag.rhFactor}`)?.unitsNeeded ?? 0) >=
                        inStockBags.filter((b) => b.nhomMau === bag.nhomMau && b.rhFactor === bag.rhFactor).length;
                      return (
                      <div
                        key={bag.id}
                        className={`rounded-xl border p-2.5 text-xs flex items-center justify-between gap-2 shadow-2xs transition ${
                          isReserved
                            ? 'border-emerald-300 bg-emerald-50/70'
                            : dispBlood === bag.nhomMau && dispRh === bag.rhFactor
                              ? 'border-sky-300 bg-sky-50/70'
                              : 'border-slate-200 bg-white hover:border-sky-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <BloodGroupPill group={bag.nhomMau} rh={bag.rhFactor} />
                            <span
                              className="font-mono font-bold text-[11px] text-slate-900 truncate"
                              title={bag.maVachTuiMau}
                            >
                              {bag.maVachTuiMau.length > 22
                                ? `${bag.maVachTuiMau.slice(0, 22)}...`
                                : bag.maVachTuiMau}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500 mt-1">
                            {bag.theTich}ml • {bag.viTriKhoLanh || 'Kho Trung Tâm'} • Hạn: {bag.ngayHetHan ? bag.ngayHetHan.slice(0, 10) : '—'} (còn {bag.daysRemaining} ngày)
                          </div>
                        </div>
                        {isReserved ? (
                          <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-800 px-2 py-1 text-[10px] font-bold">
                            <Check className="h-3 w-3" />
                            Đã chọn xuất
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={groupFull}
                            onClick={() => {
                              setDispBlood(bag.nhomMau);
                              setDispRh(bag.rhFactor);
                              addOrMergeCartItem(bag.nhomMau, bag.rhFactor, 1, bag.id);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition shadow-2xs"
                            title="Thêm 1 túi nhóm này vào danh sách mục máu chuyển đi"
                          >
                            <Plus className="h-3 w-3" />
                            Thêm xuất
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {dispatchHospitals.length === 0 && (
              <Alert
                tone="error"
                message="Chưa có đủ Bệnh viện Đa khoa Đồng Nai và Bệnh viện Đa khoa Thống Nhất trong danh sách hợp tác nên không thể điều phối."
              />
            )}
            <form onSubmit={handleDispatch} className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-medium text-slate-700">Bệnh viện tiếp nhận</label>
                <select
                  value={dispHospitalId}
                  onChange={(e) => setDispHospitalId(e.target.value)}
                  disabled={dispatchHospitals.length === 0}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
                >
                  {dispatchHospitals.map((h) => (
                    <option key={h.id} value={h.id.toLowerCase()}>
                      {h.tenBenhVien}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-xs font-medium text-slate-700">Nhóm</label>
                  <select
                    value={dispBlood}
                    onChange={(e) => setDispBlood(e.target.value as BloodType)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="AB">AB</option>
                    <option value="O">O</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Rh</label>
                  <select
                    value={dispRh}
                    onChange={(e) => setDispRh(e.target.value as RhFactor)}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm bg-white"
                  >
                    <option value="+">+</option>
                    <option value="-">-</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Số túi</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={dispUnits}
                    onChange={(e) => setDispUnits(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Emergency Request UUID (tùy chọn)
                </label>
                <input
                  type="text"
                  value={dispEmergencyId}
                  onChange={(e) => setDispEmergencyId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
                  placeholder="Để trống nếu xuất thường"
                />
              </div>
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                  <label>Biển số xe 115</label>
                  <button
                    type="button"
                    onClick={() => {
                      setBienSoXe('60B-115.88');
                      setTaiXeHotline('0912345678');
                    }}
                    className="text-[11px] text-sky-600 hover:underline cursor-pointer font-bold"
                  >
                    Điền mẫu Xe 115
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={bienSoXe}
                  onChange={(e) => setBienSoXe(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-slate-700">Hotline tài xế</label>
                <input
                  type="text"
                  required
                  value={taiXeHotline}
                  onChange={(e) => setTaiXeHotline(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex items-center gap-2">
                  <Droplets className="h-4 w-4 text-rose-600" />
                  <span>
                    Kho nhóm <strong>{dispBlood}{dispRh}</strong> còn khả dụng{' '}
                    <strong className="text-slate-900">{selectedRemainingAfterCart}/{availableDispUnits} túi</strong> (
                    {selectedRemainingMlAfterCart.toLocaleString('vi-VN')} ml)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={
                      selectedRemainingAfterCart === 0 ||
                      dispUnits < 1 ||
                      dispUnits > selectedRemainingAfterCart
                    }
                    onClick={() => addOrMergeCartItem(dispBlood, dispRh, Number(dispUnits))}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm mục {dispBlood}{dispRh} ({dispUnits} túi) vào danh sách chuyển
                  </button>
                </div>
              </div>

              {/* DANH SÁCH NHIỀU MỤC MÁU CHUYỂN ĐI (CÓ SỬA / XÓA & LINK KHO MÁU) */}
              {dispatchCart.length > 0 && (
                <div className="sm:col-span-3 rounded-2xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>
                      Danh sách mục máu chuyển đi ({dispatchCart.length} nhóm • Tổng {cartTotalUnits} túi)
                    </span>
                    <button
                      type="button"
                      onClick={() => setDispatchCart([])}
                      className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                    >
                      Xóa toàn bộ danh sách
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-xl border border-sky-200 bg-white">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Loại máu</th>
                          <th className="py-2 px-3">Số túi chuyển</th>
                          <th className="py-2 px-3">Thể tích dự kiến (FEFO)</th>
                          <th className="py-2 px-3">Tồn kho sau xuất</th>
                          <th className="py-2 px-3 text-right">Sửa / Xóa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dispatchCart.map((item) => {
                          const matchingBags = inStockBags.filter(
                            (b) => b.nhomMau === item.bloodType && b.rhFactor === item.rhFactor,
                          );
                          const stockCount = matchingBags.length;
                          const allocatedBags = reservedAllocation.bagsByGroup.get(item.id) ?? [];
                          const estimatedMl = reservedAllocation.mlByGroup.get(item.id) ?? 0;
                          const remainAfter = stockCount - item.unitsNeeded;
                          const isEditingThis = editingCartId === item.id;

                          return (
                            <tr key={item.id}>
                              <td className="py-2 px-3">
                                {isEditingThis ? (
                                  <div className="inline-flex gap-1">
                                    <select
                                      value={editCartBlood}
                                      onChange={(e) => setEditCartBlood(e.target.value as BloodType)}
                                      className="rounded border border-slate-300 px-1.5 py-1 text-xs bg-white font-bold"
                                    >
                                      <option value="A">A</option>
                                      <option value="B">B</option>
                                      <option value="AB">AB</option>
                                      <option value="O">O</option>
                                    </select>
                                    <select
                                      value={editCartRh}
                                      onChange={(e) => setEditCartRh(e.target.value as RhFactor)}
                                      className="rounded border border-slate-300 px-1.5 py-1 text-xs bg-white font-bold"
                                    >
                                      <option value="+">+</option>
                                      <option value="-">-</option>
                                    </select>
                                  </div>
                                ) : (
                                  <div className="space-y-1">
                                    <BloodGroupPill group={item.bloodType} rh={item.rhFactor} />
                                    {allocatedBags.length > 0 && (
                                      <div className="flex flex-wrap gap-1 pt-0.5">
                                        {allocatedBags.map((bag) => (
                                          <span
                                            key={bag.id}
                                            className="inline-block rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700"
                                            title={bag.maVachTuiMau}
                                          >
                                            {bag.maVachTuiMau}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-2 px-3 font-bold text-slate-900">
                                {isEditingThis ? (
                                  <input
                                    type="number"
                                    min={1}
                                    value={editCartUnits}
                                    onChange={(e) => setEditCartUnits(Number(e.target.value))}
                                    className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                                  />
                                ) : (
                                  `${item.unitsNeeded} túi`
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-600">
                                {estimatedMl.toLocaleString('vi-VN')} ml
                              </td>
                              <td className="py-2 px-3">
                                {remainAfter < 0 ? (
                                  <span className="font-bold text-rose-600">
                                    Thiếu {Math.abs(remainAfter)} túi (Kho còn {stockCount})
                                  </span>
                                ) : (
                                  <span className="font-semibold text-emerald-700">
                                    Kho còn {remainAfter}/{stockCount} túi
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {isEditingThis ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveCartItemEdit(item.id)}
                                        className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 cursor-pointer"
                                      >
                                        <Check className="h-3 w-3" />
                                        Lưu
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingCartId(null)}
                                        className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                                      >
                                        Hủy
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleStartEditCartItem(item)}
                                        className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                      >
                                        <Pencil className="h-3 w-3" />
                                        Sửa
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveCartItem(item.id)}
                                        className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        Xóa
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  {dispatchCart.length > 0 ? (
                    <span className="font-semibold text-sky-800">
                      Sẵn sàng xuất theo danh sách: {cartTotalUnits} túi ({dispatchCart.map((i) => `${i.bloodType}${i.rhFactor}×${i.unitsNeeded}`).join(', ')})
                    </span>
                  ) : availableDispUnits === 0 ? (
                    <span className="font-bold text-rose-700">
                      ❌ Hết túi máu nhóm {dispBlood}{dispRh} trong kho trung tâm!
                    </span>
                  ) : isOverDispUnits ? (
                    <span className="font-bold text-rose-700">
                      ⚠ Vượt quá tồn kho (Kho có {availableDispUnits} túi)!
                    </span>
                  ) : (
                    <span className="font-semibold text-emerald-700">
                      ✓ Xuất nhanh {dispUnits} túi ({dispBlood}{dispRh}) → Sau xuất còn {remainingDispUnits} túi trong Kho máu
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={isOverDispUnits || dispatchHospitals.length === 0}
                  className="rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Điều phối chuyển {effectiveDispatchUnits} túi máu cho Bệnh viện
                </button>
              </div>
            </form>
          </Card>
        )}
      </div>

      <SosPanel
        hospitals={hospitals}
        emergencies={emergencies}
        inStockBags={inStockBags}
        onCreated={handlePrepareSosDispatch}
        onPrepareDispatch={canDispatchToHospital ? handlePrepareSosDispatch : undefined}
        onRefresh={loadData}
      />

      {/* Dispatches History */}
      <Card id="dispatch-history-section" className="p-4 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <h2 className="font-bold text-slate-900 flex items-center gap-2">
              <Truck className="h-5 w-5 text-sky-600" />
              Lịch sử vận chuyển &amp; Trạng thái Bệnh viện tiếp nhận
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Theo dõi hành trình giữa kho trung tâm và hai bệnh viện, cùng trạng thái, xe vận chuyển và xác nhận tiếp nhận
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            className="text-xs text-slate-600 hover:text-slate-900 border border-slate-200 bg-white rounded-lg px-2.5 py-1 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Cập nhật trạng thái
          </button>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2 mb-3">
          <button
            type="button"
            onClick={() => {
              setDispatchFilterTab('ALL');
              setDispatchPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
              dispatchFilterTab === 'ALL'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Tất cả ({matchingDispatches.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setDispatchFilterTab('IN_TRANSIT');
              setDispatchPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              dispatchFilterTab === 'IN_TRANSIT'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
            Đang trên xe 115 ({inTransitDispatchesCount})
          </button>
          <button
            type="button"
            onClick={() => {
              setDispatchFilterTab('DELIVERED');
              setDispatchPage(1);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5 ${
              dispatchFilterTab === 'DELIVERED'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Viện đã nhận vào kho ({deliveredDispatchesCount})
          </button>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={dispatchSearch}
              onChange={(event) => {
                setDispatchSearch(event.target.value);
                setDispatchPage(1);
              }}
              placeholder="Tìm mã chuyến, mã túi, xe..."
              aria-label="Tìm lịch sử vận chuyển"
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </label>
          <select
            value={dispatchHospitalFilter}
            onChange={(event) => {
              setDispatchHospitalFilter(event.target.value);
              setDispatchPage(1);
            }}
            aria-label="Lọc lịch sử vận chuyển theo bệnh viện nhận"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="">Tất cả bệnh viện nhận</option>
            {dispatchHospitalOptions.map((hospital) => (
              <option key={hospital.id} value={hospital.id}>
                {hospital.name}
              </option>
            ))}
          </select>
          <select
            value={dispatchBloodGroupFilter}
            onChange={(event) => {
              setDispatchBloodGroupFilter(event.target.value);
              setDispatchPage(1);
            }}
            aria-label="Lọc lịch sử vận chuyển theo nhóm máu"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
          >
            <option value="">Tất cả nhóm máu</option>
            {dispatchBloodGroupOptions.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </select>
        </div>

        <table className="w-full text-sm text-left">
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold">
            <tr>
              <th className="py-2.5 pr-4">Mã chuyến</th>
              <th className="py-2.5 pr-4">Hành trình điều phối</th>
              <th className="py-2.5 pr-4">Nhóm máu</th>
              <th className="py-2.5 pr-4">Số túi</th>
              <th className="py-2.5 pr-4">Xe 115 &amp; Tài xế</th>
              <th className="py-2.5 pr-4">Thời gian xuất</th>
              <th className="py-2.5">Trạng thái khi nhận được</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {filteredDispatches.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-center text-slate-400">
                  {dispatches.length === 0
                    ? 'Chưa có chuyến xuất kho nào'
                    : matchingDispatches.length === 0
                      ? 'Không tìm thấy chuyến phù hợp với nội dung tìm kiếm hoặc bộ lọc'
                      : 'Không có chuyến điều phối nào trong mục đã chọn'}
                </td>
              </tr>
            ) : (
              paginatedDispatches.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/60 transition">
                  <td className="py-3 pr-4 font-mono font-bold text-slate-900">
                    {d.id.slice(0, 8).toUpperCase()}
                  </td>
                  <td className="py-3 pr-4 font-bold text-slate-900">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{d.tenBenhVienXuat || 'Kho Trung tâm Hội Chữ Thập Đỏ'}</span>
                      {d.emergencyRequestId && <Badge tone="red">SOS</Badge>}
                    </div>
                    <div className="text-[11px] font-medium text-slate-500">
                      → {d.tenBenhVien || 'Bệnh viện liên kết'}
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    {renderBloodGroupPills(d.nhomMauList)}
                  </td>
                  <td className="py-3 pr-4 font-semibold text-slate-800 tabular-nums">
                    {d.soTuiMau} túi
                    {d.soTuiDaNhan !== undefined && d.soTuiDaNhan > 0 && (
                      <span className="text-[10px] text-emerald-700 block font-normal">
                        Đã nhận: {d.soTuiDaNhan}/{d.soTuiMau}
                      </span>
                    )}
                    {d.maVachTuiMauList && (
                      <div className="mt-1.5 flex max-w-72 flex-col gap-1.5">
                        {d.maVachTuiMauList.split(',').map((rawCode) => {
                          const code = rawCode.trim();
                          if (!code) return null;
                          const qrSrc = `/api/v1/medical/bag-qr?format=svg&code=${encodeURIComponent(code)}&baseUrl=${encodeURIComponent(window.location.origin)}`;
                          return (
                            <div
                              key={code}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/80 p-1.5"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setQrBagModal({
                                    code,
                                    dispatchCode: d.id.slice(0, 8).toUpperCase(),
                                    hospitalName: d.tenBenhVien || 'Bệnh viện tiếp nhận',
                                  })
                                }
                                title="Bấm để phóng to mã QR xác nhận túi máu tại bệnh viện"
                                className="shrink-0 rounded-md border border-emerald-200 bg-white p-0.5 hover:border-emerald-400 cursor-pointer transition"
                              >
                                <img
                                  src={qrSrc}
                                  alt={`QR xác nhận túi máu ${code}`}
                                  loading="lazy"
                                  decoding="async"
                                  className="h-14 w-14 block bg-white"
                                />
                              </button>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="font-mono text-[10px] font-semibold text-slate-800 break-all leading-tight">
                                  {code}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQrBagModal({
                                        code,
                                        dispatchCode: d.id.slice(0, 8).toUpperCase(),
                                        hospitalName: d.tenBenhVien || 'Bệnh viện tiếp nhận',
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                                  >
                                    <QrCode className="h-3 w-3" />
                                    QR Check BV
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-slate-600">
                    {d.hospitalId ? (
                      <>
                        <div className="font-semibold text-slate-800">{d.bienSoXe}</div>
                        <div className="text-[11px] text-slate-500">Hotline: {d.taiXeHotline}</div>
                      </>
                    ) : (
                      <div className="text-xs font-medium text-slate-600">
                        {d.bienSoXe || 'Xuất trực tiếp'}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4 text-slate-500">
                    {formatDateTimeVi(d.thoiGianXuatKho)}
                  </td>
                  <td className="py-3">
                    {d.trangThaiGiao === 'DELIVERED' ? (
                      <div className="space-y-1 p-2 rounded-lg bg-emerald-50/80 border border-emerald-200">
                        <div className="flex items-center gap-1.5">
                          <Badge tone="emerald">✅ ĐÃ NHẬP KHO VIỆN</Badge>
                        </div>
                        <div className="text-[11px] text-emerald-900 font-semibold flex items-center gap-1">
                          <span>🕒 Tiếp nhận:</span>
                          <span className="font-mono">{formatDateTimeVi(d.thoiGianTiepNhan)}</span>
                        </div>
                        {d.nguoiTiepNhan && (
                          <div className="text-[11px] text-slate-700">
                            👨‍⚕️ Người nhận: <span className="font-semibold text-slate-900">{d.nguoiTiepNhan}</span>
                          </div>
                        )}
                        {d.nhietDoGhiNhan != null && (
                          <div className="text-[11px] text-blue-700 font-bold flex items-center gap-1">
                            🌡 <span>Nhiệt độ đối soát:</span>
                            <span className="font-mono bg-blue-100 px-1 py-0.5 rounded text-blue-900">{d.nhietDoGhiNhan}°C</span>
                            <span className="text-[10px] text-emerald-700 font-normal">(Đạt chuẩn 2-6°C)</span>
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500 border-t border-emerald-200/60 pt-0.5 mt-0.5">
                          {d.hospitalId
                            ? `🏥 ${d.tenBenhVien} đã sàng lọc & đối chứng nhóm máu`
                            : `📦 Đã xuất giao tới: ${d.tenBenhVien}`}
                        </div>
                      </div>
                    ) : d.trangThaiGiao === 'PARTIAL_RECEIVED' ? (
                      <div className="space-y-1 p-2 rounded-lg bg-blue-50/80 border border-blue-200">
                        <Badge tone="blue">TIẾP NHẬN MỘT PHẦN</Badge>
                        <div className="text-[11px] text-blue-900">
                          Đã nhận {d.soTuiDaNhan}/{d.soTuiMau} túi vào kho
                        </div>
                        {d.thoiGianTiepNhan && (
                          <div className="text-[11px] text-blue-900 font-semibold flex items-center gap-1">
                            <span>🕒 Gần nhất:</span>
                            <span className="font-mono">{formatDateTimeVi(d.thoiGianTiepNhan)}</span>
                          </div>
                        )}
                        {renderDispatchReceiveActions(d.id)}
                      </div>
                    ) : (
                      <div className="space-y-1 p-2 rounded-lg bg-amber-50/80 border border-amber-200">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                          <span className="h-2 w-2 rounded-full bg-amber-500 animate-ping" />
                          🚚 Đang trên xe 115 ({d.bienSoXe || 'Xe 115'})
                        </span>
                        <div className="text-[11px] text-amber-950 font-medium mt-0.5">
                          Chờ {d.tenBenhVien || 'Bệnh viện'} tiếp nhận &amp; sàng lọc
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Hotline lái xe: {d.taiXeHotline || '115'}
                        </div>
                        {canDispatchToHospital && (d.soTuiDaNhan ?? 0) === 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5 border-t border-amber-200 pt-2">
                            <button
                              type="button"
                              onClick={() => openEditDispatchModal(d)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" />
                              Sửa mục máu / chuyến
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingDispatch(d)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              Xóa &amp; hoàn kho
                            </button>
                          </div>
                        )}
                        {renderDispatchReceiveActions(d.id)}
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <PaginationControls
          page={dispatchPage}
          totalPages={dispatchPageCount}
          total={filteredDispatches.length}
          pageSize={BAG_LIST_PAGE_SIZE}
          onPageChange={setDispatchPage}
          itemLabel="chuyến"
        />
      </Card>

      {editingDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Sửa chuyến điều phối &amp; mục máu chuyển đi
                </h2>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  Mã chuyến: {editingDispatch.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingDispatch(null)}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {editDispError && <Alert tone="error" message={editDispError} />}
            <form onSubmit={handleSaveEditDispatch} className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-700">Bệnh viện tiếp nhận</label>
                  <select
                    value={editDispHospitalId}
                    onChange={(e) => setEditDispHospitalId(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
                  >
                    {dispatchHospitals.map((h) => (
                      <option key={h.id} value={h.id.toLowerCase()}>
                        {h.tenBenhVien}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Biển số xe 115</label>
                  <input
                    type="text"
                    required
                    value={editDispBienSoXe}
                    onChange={(e) => setEditDispBienSoXe(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-700">Hotline tài xế</label>
                  <input
                    type="text"
                    required
                    value={editDispHotline}
                    onChange={(e) => setEditDispHotline(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  Mục máu chuyển đi (tự động hoàn túi cũ &amp; lấy FEFO mới theo Kho máu)
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="block text-[11px] text-slate-600">Nhóm</label>
                    <select
                      value={editDispNewBlood}
                      onChange={(e) => setEditDispNewBlood(e.target.value as BloodType)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="AB">AB</option>
                      <option value="O">O</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600">Rh</label>
                    <select
                      value={editDispNewRh}
                      onChange={(e) => setEditDispNewRh(e.target.value as RhFactor)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold"
                    >
                      <option value="+">+</option>
                      <option value="-">-</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600">Số túi</label>
                    <input
                      type="number"
                      min={1}
                      value={editDispNewUnits}
                      onChange={(e) => setEditDispNewUnits(Number(e.target.value))}
                      className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddItemInEditModal}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm nhóm máu
                  </button>
                </div>

                <div className="space-y-1.5">
                  {editDispItems.map((item) => {
                    const maxAvail = getEditableMaxForGroup(item.bloodType, item.rhFactor);
                    return (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <BloodGroupPill group={item.bloodType} rh={item.rhFactor} />
                          <span className="text-slate-500">Khả dụng tối đa: {maxAvail} túi</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, maxAvail)}
                            value={item.unitsNeeded}
                            onChange={(e) => {
                              const next = Math.max(1, Number(e.target.value));
                              setEditDispItems((prev) =>
                                prev.map((row) =>
                                  row.id === item.id ? { ...row, unitsNeeded: next } : row,
                                ),
                              );
                            }}
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-bold"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setEditDispItems((prev) => prev.filter((row) => row.id !== item.id))
                            }
                            className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            Xóa
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingDispEdit}
                  onClick={() => setEditingDispatch(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingDispEdit}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {savingDispEdit ? 'Đang lưu...' : 'Lưu thay đổi & đồng bộ Kho'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingDispatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold text-slate-900">Xác nhận xóa chuyến điều phối</h2>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa chuyến{' '}
              <span className="font-mono font-bold text-slate-900">
                {deletingDispatch.id.slice(0, 8).toUpperCase()}
              </span>{' '}
              giao cho <strong>{deletingDispatch.tenBenhVien}</strong>?
            </p>
            <p className="mt-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
              Toàn bộ {deletingDispatch.soTuiMau} túi máu ({deletingDispatch.nhomMauList}) đang trên
              xe sẽ tự động hoàn trả về trạng thái sẵn sàng (<strong>IN_STOCK</strong>) trong Kho máu.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingDisp}
                onClick={() => setDeletingDispatch(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingDisp}
                onClick={() => void handleDeleteDispatch()}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {deletingDisp ? 'Đang xóa...' : 'Xóa & Hoàn kho'}
              </button>
            </div>
          </div>
        </div>
      )}

      {qrBagModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setQrBagModal(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl space-y-4 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 text-left">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Mã QR Xác Nhận Túi Máu Tại Bệnh Viện
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chuyến <strong className="font-mono text-slate-800">{qrBagModal.dispatchCode}</strong> →{' '}
                  <strong>{qrBagModal.hospitalName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQrBagModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <div className="flex justify-center rounded-2xl border border-emerald-200 bg-white p-4">
              <img
                src={`/api/v1/medical/bag-qr?format=svg&code=${encodeURIComponent(qrBagModal.code)}&baseUrl=${encodeURIComponent(window.location.origin)}`}
                alt={`Mã QR xác nhận túi máu ${qrBagModal.code}`}
                className="h-56 w-56 block bg-white"
              />
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 font-mono text-xs font-bold text-slate-800 break-all">
              {qrBagModal.code}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const targetCode = qrBagModal.code;
                  setQrBagModal(null);
                  navigate(`/app/confirm-bag?scan=${encodeURIComponent(targetCode)}`);
                }}
                className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 cursor-pointer"
              >
                Mở phiếu xác nhận
              </button>
              <button
                type="button"
                onClick={() => setQrBagModal(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
