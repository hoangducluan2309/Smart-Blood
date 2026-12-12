import {
  Edit2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';

import { Alert, Card, PaginationControls } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { apiRequest, ApiClientError } from '../lib/api';
import { filterTv2Accounts, filterTv2Hospitals } from '../lib/tv2DataScope';
import type {
  AdminUserItem,
  AdminUserStats,
  HospitalItem,
  PaginationMeta,
  UserRole,
} from '../types/api';

interface VaultAuditMeta {
  actionLabel?: string;
  requestId?: string | null;
  donorId?: string | null;
  donorName?: string | null;
  nhomMauHiem?: string | null;
  maBenhAn?: string | null;
  openerName?: string | null;
  openerIdNumber?: string | null;
  reason?: string | null;
  unlockMode?: string | null;
  requestStatus?: string | null;
  approverEmail?: string | null;
  expiresAt?: string | null;
}

interface AuditLogEntry {
  id: string;
  userId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  actorHospitalName?: string | null;
  hanhDong: string;
  bangTacDong?: string | null;
  chiTiet?: string | null;
  noiDungChiTiet?: string | null;
  vaultMeta?: VaultAuditMeta | null;
  ipAddress?: string | null;
  thoiGian?: string;
}

function formatActorRoleLabel(role?: string | null): string {
  switch (role) {
    case 'ADMIN':
      return 'Quản trị viên';
    case 'HOSPITAL_STAFF':
      return 'Bác sĩ / NV Bệnh viện';
    case 'RED_CROSS_STAFF':
      return 'NV Hội Chữ thập đỏ';
    case 'REGISTERED_DONOR':
      return 'Người hiến máu';
    default:
      return role || 'Hệ thống';
  }
}

const ADMIN_LIST_PAGE_SIZE = 5;

function summarizeUsers(users: AdminUserItem[]): AdminUserStats {
  return {
    totalUsers: users.length,
    activeUsers: users.filter((u) => u.trangThai === 'ACTIVE').length,
    lockedUsers: users.filter((u) => u.trangThai === 'LOCKED').length,
    approverUsers: users.filter((u) => u.laNguoiPheDuyet).length,
    adminUsers: users.filter((u) => u.vaiTro === 'ADMIN').length,
    redCrossUsers: users.filter((u) => u.vaiTro === 'RED_CROSS_STAFF').length,
    hospitalUsers: users.filter((u) => u.vaiTro === 'HOSPITAL_STAFF').length,
    donorUsers: users.filter((u) => u.vaiTro === 'REGISTERED_DONOR').length,
  };
}

interface MatrixRow {
  stt: number;
  chucNang: string;
  moTa?: string;
  user: { text: string; tone: 'green' | 'red' | 'amber' };
  hoiCtd: { text: string; tone: 'green' | 'red' | 'amber' };
  bacSi: { text: string; tone: 'green' | 'red' | 'amber' };
  admin: { text: string; tone: 'green' | 'red' | 'amber' };
}

const PERMISSION_MATRIX: MatrixRow[] = [
  {
    stt: 1,
    chucNang: 'Quản lý tài khoản cá nhân',
    moTa: 'Cập nhật thông tin cá nhân, đổi mật khẩu, xem hồ sơ',
    user: { text: 'Có', tone: 'green' },
    hoiCtd: { text: 'Giới hạn', tone: 'amber' },
    bacSi: { text: 'Giới hạn', tone: 'amber' },
    admin: { text: 'Có', tone: 'green' },
  },
  {
    stt: 2,
    chucNang: 'Đăng ký hiến máu',
    moTa: 'Đăng ký tham gia chiến dịch hiến máu qua web / QR',
    user: { text: 'Có', tone: 'green' },
    hoiCtd: { text: 'Hỗ trợ', tone: 'amber' },
    bacSi: { text: 'Không', tone: 'red' },
    admin: { text: 'Hỗ trợ', tone: 'amber' },
  },
  {
    stt: 3,
    chucNang: 'Tạo chiến dịch',
    moTa: 'Lên kế hoạch và thiết lập sự kiện hiến máu mới',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Có', tone: 'green' },
    bacSi: { text: 'Tham vấn', tone: 'amber' },
    admin: { text: 'Cấu hình', tone: 'amber' },
  },
  {
    stt: 4,
    chucNang: 'Duyệt lịch đăng ký',
    moTa: 'Phê duyệt danh sách người đăng ký tham gia sự kiện',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Có', tone: 'green' },
    bacSi: { text: 'Không', tone: 'red' },
    admin: { text: 'Giám sát', tone: 'amber' },
  },
  {
    stt: 5,
    chucNang: 'Check-in',
    moTa: 'Tiếp nhận người hiến tại điểm hiến máu, cấp số thứ tự (STT)',
    user: { text: 'QR', tone: 'amber' },
    hoiCtd: { text: 'Có', tone: 'green' },
    bacSi: { text: 'Xem', tone: 'amber' },
    admin: { text: 'Giám sát', tone: 'amber' },
  },
  {
    stt: 6,
    chucNang: 'Khai báo sức khỏe',
    moTa: 'Khai báo tiền sử bệnh, tình trạng sức khỏe trước khi khám',
    user: { text: 'Có', tone: 'green' },
    hoiCtd: { text: 'Hỗ trợ', tone: 'amber' },
    bacSi: { text: 'Xem', tone: 'amber' },
    admin: { text: 'Không', tone: 'red' },
  },
  {
    stt: 7,
    chucNang: 'Kết luận đủ điều kiện',
    moTa: 'Khám lâm sàng, xét nghiệm sàng lọc và kết luận đủ điều kiện hiến',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Không', tone: 'red' },
    bacSi: { text: 'Có', tone: 'green' },
    admin: { text: 'Không', tone: 'red' },
  },
  {
    stt: 8,
    chucNang: 'Ghi nhận hiến máu',
    moTa: 'Thực hiện lấy máu vào túi, ghi nhận thể tích thực tế',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Theo dõi', tone: 'amber' },
    bacSi: { text: 'Có', tone: 'green' },
    admin: { text: 'Không', tone: 'red' },
  },
  {
    stt: 9,
    chucNang: 'Quản lý mã túi máu',
    moTa: 'In tem định danh dán lên túi máu theo STT, quét barcode nhập kho',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Theo dõi', tone: 'amber' },
    bacSi: { text: 'Có', tone: 'green' },
    admin: { text: 'Cấu hình', tone: 'amber' },
  },
  {
    stt: 10,
    chucNang: 'Xem lịch sử hiến',
    moTa: 'Tra cứu lịch sử hiến máu, kết quả xét nghiệm và chứng nhận',
    user: { text: 'Của mình', tone: 'green' },
    hoiCtd: { text: 'Theo nhiệm vụ', tone: 'amber' },
    bacSi: { text: 'Theo nhiệm vụ', tone: 'amber' },
    admin: { text: 'Kiểm soát', tone: 'amber' },
  },
  {
    stt: 11,
    chucNang: 'Báo cáo chiến dịch',
    moTa: 'Tổng kết số lượng người tham gia, thể tích máu thu được',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Có', tone: 'green' },
    bacSi: { text: 'Chuyên môn', tone: 'amber' },
    admin: { text: 'Có', tone: 'green' },
  },
  {
    stt: 12,
    chucNang: 'Quản lý phân quyền',
    moTa: 'Cấp quyền, tạo tài khoản, khóa tài khoản, phân bổ vai trò RBAC',
    user: { text: 'Không', tone: 'red' },
    hoiCtd: { text: 'Không', tone: 'red' },
    bacSi: { text: 'Không', tone: 'red' },
    admin: { text: 'Có', tone: 'green' },
  },
];

function MatrixBadge({ text, tone }: { text: string; tone: 'green' | 'red' | 'amber' }) {
  if (tone === 'green') {
    return (
      <span className="inline-flex items-center justify-center min-w-[76px] rounded-lg px-2.5 py-1 text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
        {text}
      </span>
    );
  }
  if (tone === 'red') {
    return (
      <span className="inline-flex items-center justify-center min-w-[76px] rounded-lg px-2.5 py-1 text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">
        {text}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center min-w-[76px] rounded-lg px-2.5 py-1 text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
      {text}
    </span>
  );
}

export function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [stats, setStats] = useState<AdminUserStats>({
    totalUsers: 0,
    activeUsers: 0,
    lockedUsers: 0,
    approverUsers: 0,
    adminUsers: 0,
    redCrossUsers: 0,
    hospitalUsers: 0,
    donorUsers: 0,
  });
  const [hospitals, setHospitals] = useState<HospitalItem[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [tab, setTab] = useState<'matrix' | 'users' | 'audit'>('users');

  // Filters for users
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [filterRole, setFilterRole] = useState<UserRole | ''>('');
  const [filterStatus, setFilterStatus] = useState<'ACTIVE' | 'LOCKED' | ''>('');
  const [filterApprover, setFilterApprover] = useState<string>(''); // '', 'true', 'false'

  // Pagination for users
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: ADMIN_LIST_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });

  // Filters & pagination for Audit Logs
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState('');
  const [logPage, setLogPage] = useState(1);

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addEmail, setAddEmail] = useState('');
  const [addPassword, setAddPassword] = useState('SmartBlood@2026');
  const [addRole, setAddRole] = useState<UserRole>('RED_CROSS_STAFF');
  const [addHospitalId, setAddHospitalId] = useState('');
  const [addIsApprover, setAddIsApprover] = useState(false);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);

  const [editingUser, setEditingUser] = useState<AdminUserItem | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('RED_CROSS_STAFF');
  const [editHospitalId, setEditHospitalId] = useState('');
  const [editIsApprover, setEditIsApprover] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);

  // States
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Load stats
  const loadStats = useCallback(async () => {
    try {
      const res = await apiRequest<{ items: AdminUserItem[] }>('/api/v1/admin/users', {
        query: { limit: 'all' },
      });
      setStats(summarizeUsers(filterTv2Accounts(res.data.items)));
    } catch {
      // Keep the last successfully loaded summary.
    }
  }, []);

  // Load hospitals
  const loadHospitals = useCallback(async () => {
    try {
      const res = await apiRequest<HospitalItem[]>('/api/v1/hospital/hospitals');
      setHospitals(filterTv2Hospitals(res.data));
    } catch {
      // Ignore
    }
  }, []);

  // Load users list
  const loadUsers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const queryParams: Record<string, string | number> = { limit: 'all' };
      if (filterRole) queryParams.vaiTro = filterRole;
      if (filterStatus) queryParams.trangThai = filterStatus;
      if (filterApprover === 'true') queryParams.laNguoiPheDuyet = 'true';
      if (filterApprover === 'false') queryParams.laNguoiPheDuyet = 'false';
      if (debouncedSearch.trim()) queryParams.q = debouncedSearch.trim();

      const res = await apiRequest<{ items: AdminUserItem[] }>('/api/v1/admin/users', {
        query: queryParams,
      });

      const matchingUsers = filterTv2Accounts(res.data.items);
      const pageSize = ADMIN_LIST_PAGE_SIZE;
      const totalPages = Math.max(1, Math.ceil(matchingUsers.length / pageSize));
      const currentPage = Math.min(page, totalPages);

      setUsers(matchingUsers);
      setPagination({
        page: currentPage,
        limit: pageSize,
        total: matchingUsers.length,
        totalPages,
      });
      if (currentPage !== page) setPage(currentPage);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Không thể tải danh sách tài khoản');
    } finally {
      setIsLoading(false);
    }
  }, [page, filterRole, filterStatus, filterApprover, debouncedSearch]);

  // Load audit logs
  const loadAuditLogs = useCallback(async () => {
    try {
      const res = await apiRequest<AuditLogEntry[]>('/api/v1/inventory/audit-logs');
      setLogs(res.data);
    } catch {
      // Ignore
    }
  }, []);

  // Initial load
  useEffect(() => {
    void loadStats();
    void loadHospitals();
    void loadAuditLogs();
  }, [loadStats, loadHospitals, loadAuditLogs]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  // Reset all filters
  const handleResetFilters = () => {
    setSearch('');
    setFilterRole('');
    setFilterStatus('');
    setFilterApprover('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(search || filterRole || filterStatus || filterApprover);

  // Toggle user active / locked status
  const handleToggleStatus = async (u: AdminUserItem) => {
    const nextStatus = u.trangThai === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/v1/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: { trangThai: nextStatus },
      });
      setNotice(
        `Đã ${nextStatus === 'ACTIVE' ? 'mở khóa' : 'khóa'} tài khoản ${u.email} thành công!`,
      );
      await loadUsers();
      await loadStats();
      await loadAuditLogs();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật trạng thái thất bại');
    }
  };

  // Open Edit Role Modal
  const handleOpenEditModal = (u: AdminUserItem) => {
    setEditingUser(u);
    setEditRole(u.vaiTro);
    setEditHospitalId(u.hospitalId ?? '');
    setEditIsApprover(u.laNguoiPheDuyet);
  };

  // Submit Edit Role
  const handleSubmitEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError(null);
    setNotice(null);
    setIsSubmittingEdit(true);

    try {
      await apiRequest(`/api/v1/admin/users/${editingUser.id}/role`, {
        method: 'PATCH',
        body: {
          vaiTro: editRole,
          hospitalId: editRole === 'HOSPITAL_STAFF' && editHospitalId ? editHospitalId : null,
          laNguoiPheDuyet: editIsApprover,
        },
      });
      setNotice(`Đã cập nhật vai trò và phân quyền cho tài khoản ${editingUser.email}!`);
      setEditingUser(null);
      await loadUsers();
      await loadStats();
      await loadAuditLogs();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Cập nhật phân quyền thất bại');
    } finally {
      setIsSubmittingEdit(false);
    }
  };

  // Submit Add User
  const handleSubmitAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!addEmail.trim()) {
      setError('Vui lòng nhập email');
      return;
    }
    setError(null);
    setNotice(null);
    setIsSubmittingAdd(true);

    try {
      await apiRequest('/api/v1/admin/users', {
        method: 'POST',
        body: {
          email: addEmail.trim(),
          matKhau: addPassword.trim() || 'SmartBlood@2026',
          vaiTro: addRole,
          hospitalId: addRole === 'HOSPITAL_STAFF' && addHospitalId ? addHospitalId : null,
          laNguoiPheDuyet: addIsApprover,
        },
      });
      setNotice(`Đã tạo tài khoản ${addEmail.trim()} thành công!`);
      setIsAddModalOpen(false);
      setAddEmail('');
      setAddPassword('SmartBlood@2026');
      setAddRole('RED_CROSS_STAFF');
      setAddHospitalId('');
      setAddIsApprover(false);
      await loadUsers();
      await loadStats();
      await loadAuditLogs();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Tạo tài khoản thất bại');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  // Filtered Audit Logs
  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((log) => {
      const matchSearch =
        !q ||
        log.hanhDong.toLowerCase().includes(q) ||
        (log.chiTiet && log.chiTiet.toLowerCase().includes(q)) ||
        (log.noiDungChiTiet && log.noiDungChiTiet.toLowerCase().includes(q)) ||
        (log.actorEmail && log.actorEmail.toLowerCase().includes(q)) ||
        (log.actorHospitalName && log.actorHospitalName.toLowerCase().includes(q)) ||
        (log.vaultMeta?.donorName && log.vaultMeta.donorName.toLowerCase().includes(q)) ||
        (log.vaultMeta?.maBenhAn && log.vaultMeta.maBenhAn.toLowerCase().includes(q)) ||
        (log.vaultMeta?.openerName && log.vaultMeta.openerName.toLowerCase().includes(q)) ||
        (log.vaultMeta?.openerIdNumber && log.vaultMeta.openerIdNumber.toLowerCase().includes(q)) ||
        (log.vaultMeta?.reason && log.vaultMeta.reason.toLowerCase().includes(q)) ||
        (log.vaultMeta?.nhomMauHiem && log.vaultMeta.nhomMauHiem.toLowerCase().includes(q)) ||
        (log.ipAddress && log.ipAddress.toLowerCase().includes(q)) ||
        (log.bangTacDong && log.bangTacDong.toLowerCase().includes(q));

      const matchAction = !logActionFilter || log.hanhDong.includes(logActionFilter);
      return matchSearch && matchAction;
    });
  }, [logs, logSearch, logActionFilter]);

  const paginatedLogs = useMemo(() => {
    const start = (logPage - 1) * ADMIN_LIST_PAGE_SIZE;
    return filteredLogs.slice(start, start + ADMIN_LIST_PAGE_SIZE);
  }, [filteredLogs, logPage]);

  const totalLogPages = Math.max(1, Math.ceil(filteredLogs.length / ADMIN_LIST_PAGE_SIZE));
  const visibleUsers = useMemo(() => {
    const start = (page - 1) * ADMIN_LIST_PAGE_SIZE;
    return users.slice(start, start + ADMIN_LIST_PAGE_SIZE);
  }, [users, page]);

  useEffect(() => {
    if (logPage > totalLogPages) setLogPage(totalLogPages);
  }, [logPage, totalLogPages]);

  // Map hospital name helper
  const getHospitalName = (hId: string | null) => {
    if (!hId) return '—';
    const found = hospitals.find((h) => h.id === hId);
    return found ? found.tenBenhVien : hId.slice(0, 8);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header section with Actions */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-rose-600" />
            Quản trị Tài khoản &amp; Phân quyền
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Quản lý tập trung phân quyền nhân viên, bác sĩ bệnh viện, cấp quyền phê duyệt 4 mắt và kiểm soát nhật ký AuditLogs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void loadStats();
              void loadUsers();
              void loadAuditLogs();
            }}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Làm mới
          </button>
          {user?.vaiTro === 'ADMIN' && (
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer shadow-sm transition-all"
            >
              <Plus className="h-4 w-4" />
              Tạo tài khoản mới
            </button>
          )}
        </div>
      </div>

      {/* Global Alerts */}
      {error && <Alert tone="error" message={error} />}
      {notice && <Alert tone="success" message={notice} />}

      {/* Tabs navigation */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-2 gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              tab === 'users'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Danh sách tài khoản ({stats.totalUsers || users.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer ${
              tab === 'audit'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Nhật ký kiểm toán Audit Logs ({logs.length})
          </button>
        </div>

        {hasActiveFilters && tab === 'users' && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-800 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            Đặt lại bộ lọc
          </button>
        )}
      </div>

      {/* TAB: SƠ ĐỒ PHỐI HỢP & MA TRẬN PHÂN QUYỀN RBAC */}
      {tab === 'matrix' && (
        <div className="space-y-6">
          {/* SƠ ĐỒ PHỐI HỢP NGHIỆP VỤ (HÌNH 1) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">Sơ đồ phối hợp nghiệp vụ</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Quy trình phối hợp liên thông 4 vai trò trong một chu kỳ hiến máu nhân đạo
              </p>
            </div>

            <div className="max-w-2xl mx-auto space-y-2 py-2">
              {/* BLOCK 1: USER */}
              <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4 text-center shadow-xs">
                <div className="text-base font-extrabold text-blue-600 tracking-wide uppercase">USER</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Đăng ký tài khoản → Đăng ký hiến máu → Khai báo sức khỏe
                </div>
              </div>

              {/* ARROW 1-2 */}
              <div className="flex flex-col items-center justify-center py-1 text-slate-500">
                <div className="text-base font-bold leading-none text-slate-600">↓↑</div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Gửi yêu cầu và nhận thông báo</div>
              </div>

              {/* BLOCK 2: HỘI CHỮ THẬP ĐỎ */}
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-center shadow-xs">
                <div className="text-base font-extrabold text-emerald-600 tracking-wide uppercase">HỘI CHỮ THẬP ĐỎ</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Quản lý chiến dịch → Duyệt lịch → Check-in → Điều phối
                </div>
              </div>

              {/* ARROW 2-3 */}
              <div className="flex flex-col items-center justify-center py-1 text-slate-500">
                <div className="text-base font-bold leading-none text-slate-600">↓↑</div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Chuyển hồ sơ và nhận kết luận chuyên môn</div>
              </div>

              {/* BLOCK 3: BÁC SĨ */}
              <div className="rounded-2xl border border-purple-200 bg-purple-50/70 p-4 text-center shadow-xs">
                <div className="text-base font-extrabold text-purple-600 tracking-wide uppercase">BÁC SĨ</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Khám → Sàng lọc → Quyết định → Giám sát hiến máu → Xác nhận
                </div>
              </div>

              {/* ARROW 3-4 */}
              <div className="flex flex-col items-center justify-center py-1 text-slate-500">
                <div className="text-base font-bold leading-none text-slate-600">↓↑</div>
                <div className="text-[11px] font-medium text-slate-500 mt-0.5">Cập nhật dữ liệu và trạng thái chuyên môn</div>
              </div>

              {/* BLOCK 4: HỆ THỐNG + ADMIN */}
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-center shadow-xs">
                <div className="text-base font-extrabold text-amber-600 tracking-wide uppercase">HỆ THỐNG + ADMIN</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Lưu hồ sơ → Kiểm soát dữ liệu → Thống kê → Nhật ký → Báo cáo
                </div>
              </div>

              {/* ARROW 4-5 */}
              <div className="flex flex-col items-center justify-center py-1 text-slate-500">
                <div className="text-base font-bold leading-none text-slate-600">↓</div>
              </div>

              {/* BLOCK 5: KẾT THÚC VÒNG ĐỜI LẦN HIẾN */}
              <div className="rounded-2xl border border-teal-200 bg-teal-50/90 p-4 text-center shadow-xs">
                <div className="text-base font-extrabold text-teal-800 tracking-wide uppercase">KẾT THÚC VÒNG ĐỜI LẦN HIẾN</div>
                <div className="text-sm font-semibold text-slate-700 mt-1">
                  Hồ sơ được xác nhận hoàn tất, lưu lịch sử và chăm sóc sau hiến.
                </div>
              </div>
            </div>
          </div>

          {/* 4. BẢNG PHÂN CÔNG QUYỀN HẠN (PERMISSION MATRIX - HÌNH 2) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">4. Bảng phân công quyền hạn (Permission Matrix)</h2>
              <p className="text-xs text-slate-600 mt-1">
                Đây là bảng bạn nên dựa vào để code hệ thống RBAC (Role-Based Access Control).
              </p>
              <div className="mt-3 text-xs text-slate-700 space-y-1 bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <div className="font-semibold text-slate-800 mb-1">Ký hiệu:</div>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block rounded px-2.5 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">Có</span>
                    <span>Được phép.</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block rounded px-2.5 py-0.5 text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300">Không</span>
                    <span>Không được phép.</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="inline-block rounded px-2.5 py-0.5 text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">Giới hạn</span>
                    <span>Chỉ được thao tác theo phạm vi hoặc quyền chuyên môn.</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 w-12 text-center">STT</th>
                    <th className="py-3 px-4 min-w-[200px]">Chức năng</th>
                    <th className="py-3 px-4 text-center min-w-[120px]">User</th>
                    <th className="py-3 px-4 text-center min-w-[120px]">Hội CTĐ</th>
                    <th className="py-3 px-4 text-center min-w-[120px]">Bác sĩ</th>
                    <th className="py-3 px-4 text-center min-w-[120px]">Admin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {PERMISSION_MATRIX.map((row) => (
                    <tr key={row.stt} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3 px-4 text-center font-mono text-slate-400">{row.stt}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.chucNang}</div>
                        {row.moTa && <div className="text-[11px] text-slate-500 mt-0.5">{row.moTa}</div>}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <MatrixBadge text={row.user.text} tone={row.user.tone} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <MatrixBadge text={row.hoiCtd.text} tone={row.hoiCtd.tone} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <MatrixBadge text={row.bacSi.text} tone={row.bacSi.tone} />
                      </td>
                      <td className="py-3 px-4 text-center">
                        <MatrixBadge text={row.admin.text} tone={row.admin.tone} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed font-medium">
              <span className="font-bold">Lưu ý:</span> Quyền xem dữ liệu y tế phải được giới hạn theo nhiệm vụ. Admin kỹ thuật không nên mặc định được đọc toàn bộ hồ sơ sức khỏe chỉ vì có quyền quản trị.
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: USERS LIST */}
      {tab === 'users' && (
        <div className="space-y-4">
          {/* Search & Filters Toolbar (Giống hệt Kho máu & FEFO) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm theo email hoặc mã ID..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 pl-9 pr-4 py-2 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>

            {/* Filter Role */}
            <select
              value={filterRole}
              onChange={(e) => {
                setFilterRole(e.target.value as UserRole | '');
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:border-rose-500 focus:outline-none cursor-pointer"
            >
              <option value="">Tất cả vai trò</option>
              <option value="ADMIN">Admin (ADMIN)</option>
              <option value="RED_CROSS_STAFF">Hội Chữ Thập Đỏ (RED_CROSS_STAFF)</option>
              <option value="HOSPITAL_STAFF">Bệnh viện (HOSPITAL_STAFF)</option>
              <option value="REGISTERED_DONOR">Người hiến máu (REGISTERED_DONOR)</option>
            </select>

            {/* Filter Status */}
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as 'ACTIVE' | 'LOCKED' | '');
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:border-rose-500 focus:outline-none cursor-pointer"
            >
              <option value="">Tất cả trạng thái ({stats.totalUsers})</option>
              <option value="ACTIVE">● Đang hoạt động ({stats.activeUsers})</option>
              <option value="LOCKED">● Đang bị khóa ({stats.lockedUsers})</option>
            </select>

            {/* Filter Approver */}
            <select
              value={filterApprover}
              onChange={(e) => {
                setFilterApprover(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:border-rose-500 focus:outline-none cursor-pointer"
            >
              <option value="">Tất cả phân quyền</option>
              <option value="true">Chỉ Lãnh đạo phê duyệt (Dual-Custody Approver)</option>
              <option value="false">Nhân viên bình thường</option>
            </select>
          </div>

          {/* Users Table */}
          <Card className="p-4 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 font-semibold bg-slate-50/75">
                <tr>
                  <th className="py-3 px-4">Tài khoản &amp; Email</th>
                  <th className="py-3 px-4">Vai trò</th>
                  <th className="py-3 px-4">Bệnh viện trực thuộc</th>
                  <th className="py-3 px-4">Phê duyệt kép</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4">Ngày tạo</th>
                  <th className="py-3 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400 text-sm">
                      {isLoading ? 'Đang tải danh sách tài khoản...' : 'Không tìm thấy tài khoản người dùng phù hợp'}
                    </td>
                  </tr>
                ) : (
                  visibleUsers.map((u) => {
                    const initials = u.email.slice(0, 2).toUpperCase();
                    return (
                      <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Email & Avatar */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-black text-slate-700 border border-slate-200">
                              {initials}
                            </div>
                            <div>
                              <div className="font-semibold text-slate-900">{u.email}</div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {u.id.slice(0, 18)}...
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Vai tro */}
                        <td className="py-3 px-4">
                          {u.vaiTro === 'ADMIN' && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700">
                              Admin
                            </span>
                          )}
                          {u.vaiTro === 'RED_CROSS_STAFF' && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 border border-sky-200 px-2 py-1 text-xs font-medium text-sky-700">
                              Hội Chữ Thập Đỏ
                            </span>
                          )}
                          {u.vaiTro === 'HOSPITAL_STAFF' && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 border border-violet-200 px-2 py-1 text-xs font-medium text-violet-700">
                              Bệnh viện
                            </span>
                          )}
                          {u.vaiTro === 'REGISTERED_DONOR' && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-1 text-xs font-medium text-emerald-700">
                              Người hiến máu
                            </span>
                          )}
                        </td>

                        {/* Hospital */}
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {u.hospitalId ? (
                            <span className="font-medium text-slate-800">
                              {getHospitalName(u.hospitalId)}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>

                        {/* Approver Dual-Custody */}
                        <td className="py-3 px-4">
                          {u.laNguoiPheDuyet ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-300 px-2 py-0.5 text-xs font-bold text-amber-800">
                              <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
                              Approver 4 mắt
                            </span>
                          ) : (
                            <span className="text-slate-400 text-xs">—</span>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-3 px-4">
                          {u.tempLocked ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                              Tạm khóa Brute-force
                            </span>
                          ) : u.trangThai === 'ACTIVE' ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              Hoạt động
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-700">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                              Đã khóa
                            </span>
                          )}
                        </td>

                        {/* Created At */}
                        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString('vi-VN') : '—'}
                        </td>

                        {/* Actions */}
                        <td className="py-3 px-4 text-right">
                          {user?.vaiTro === 'ADMIN' ? (
                            <div className="inline-flex items-center gap-1.5">
                              {/* Edit Role Button */}
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(u)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs"
                                title="Chỉnh sửa vai trò & phân quyền"
                              >
                                <Edit2 className="h-3 w-3 text-slate-500" />
                                Sửa
                              </button>

                              {/* Lock / Unlock Toggle */}
                              <button
                                type="button"
                                onClick={() => void handleToggleStatus(u)}
                                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition-all cursor-pointer shadow-xs ${
                                  u.trangThai === 'ACTIVE'
                                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                                }`}
                              >
                                {u.trangThai === 'ACTIVE' ? (
                                  <>
                                    <Lock className="h-3 w-3" /> Khóa
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3 w-3" /> Mở khóa
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Chỉ xem</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            <PaginationControls
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              pageSize={pagination.limit}
              onPageChange={setPage}
              itemLabel="tài khoản"
            />
          </Card>
        </div>
      )}

      {/* TAB 2: AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="space-y-4">
          {/* Audit Logs Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Tìm theo email người mở, bệnh viện, tên người hiến, mã bệnh án, hành động, IP..."
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setLogPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 pl-9 pr-4 py-2 text-xs focus:border-rose-500 focus:outline-none"
              />
            </div>

            <select
              value={logActionFilter}
              onChange={(e) => {
                setLogActionFilter(e.target.value);
                setLogPage(1);
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 bg-white focus:border-rose-500 focus:outline-none cursor-pointer"
            >
              <option value="">Tất cả loại hành động</option>
              <option value="LOGIN">Đăng nhập &amp; Xác thực (LOGIN)</option>
              <option value="USER">Quản trị người dùng &amp; Khóa tài khoản</option>
              <option value="VAULT">Két máu hiếm (VAULT_UNLOCK / REVEAL)</option>
              <option value="INVENTORY">Kho máu &amp; FEFO / Tiếp nhận</option>
              <option value="DISPATCH">Điều phối &amp; Khẩn cấp</option>
            </select>
          </div>

          {/* Audit Logs Table */}
          <Card className="p-4 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 uppercase text-slate-500 bg-slate-50/75 font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Thời gian &amp; IP</th>
                  <th className="py-2.5 px-3">Người thực hiện / Người mở</th>
                  <th className="py-2.5 px-3">Hành động &amp; Bảng</th>
                  <th className="py-2.5 px-3">Nội dung mở &amp; Chi tiết kiểm toán</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Không tìm thấy nhật ký kiểm toán phù hợp
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((log) => {
                    const isSecurityAction =
                      log.hanhDong.includes('LOCK') ||
                      log.hanhDong.includes('FAIL') ||
                      log.hanhDong.includes('DENIED');
                    const isVaultAction = log.hanhDong.includes('VAULT');
                    const vm = log.vaultMeta;

                    return (
                      <tr key={log.id} className="hover:bg-slate-50/70 transition-colors align-top">
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="font-mono text-[11px] font-medium text-slate-700">
                            {log.thoiGian ? new Date(log.thoiGian).toLocaleString('vi-VN') : '—'}
                          </div>
                          <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                            IP: {log.ipAddress ?? '127.0.0.1'}
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[200px]">
                          {log.actorEmail ? (
                            <div className="space-y-1">
                              <div className="font-semibold text-slate-900 break-all">
                                {log.actorEmail}
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                  {formatActorRoleLabel(log.actorRole)}
                                </span>
                                {log.actorHospitalName && (
                                  <span className="inline-flex items-center rounded bg-sky-50 border border-sky-200 px-1.5 py-0.5 text-[10px] font-medium text-sky-800">
                                    {log.actorHospitalName}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : log.userId ? (
                            <div className="space-y-0.5">
                              <div className="font-mono text-[11px] text-slate-700">{log.userId}</div>
                              <div className="text-[10px] text-slate-400">ID tài khoản</div>
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              Hệ thống / Công khai
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`font-mono font-bold text-[11px] px-2 py-0.5 rounded-md inline-block ${
                              isSecurityAction
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : isVaultAction
                                ? 'bg-violet-50 text-violet-700 border border-violet-200'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {log.hanhDong}
                          </span>
                          <div className="text-[10px] text-slate-500 mt-1">
                            {log.bangTacDong ?? '—'}
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[300px]">
                          {isVaultAction && vm ? (
                            <div className="space-y-1.5 rounded-xl border border-violet-200/80 bg-violet-50/40 p-2.5">
                              <div className="font-semibold text-violet-900">
                                {vm.actionLabel ?? log.noiDungChiTiet ?? log.hanhDong}
                              </div>
                              <div className="grid gap-1 text-[11px] text-slate-700">
                                {vm.donorName && (
                                  <div>
                                    <span className="text-slate-500">Hồ sơ người hiến:</span>{' '}
                                    <strong className="text-slate-900">{vm.donorName}</strong>
                                    {vm.nhomMauHiem && (
                                      <span className="ml-1.5 inline-flex items-center rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                        {vm.nhomMauHiem}
                                      </span>
                                    )}
                                  </div>
                                )}
                                {vm.maBenhAn && (
                                  <div>
                                    <span className="text-slate-500">Mã bệnh án:</span>{' '}
                                    <strong className="font-mono text-slate-900">{vm.maBenhAn}</strong>
                                  </div>
                                )}
                                {(vm.openerName || vm.openerIdNumber) && (
                                  <div>
                                    <span className="text-slate-500">Người mở trực tiếp:</span>{' '}
                                    <strong className="text-slate-900">{vm.openerName || '—'}</strong>
                                    {vm.openerIdNumber && (
                                      <span className="ml-1.5 font-mono text-violet-800">
                                        (ID: {vm.openerIdNumber})
                                      </span>
                                    )}
                                  </div>
                                )}
                                {vm.reason && (
                                  <div>
                                    <span className="text-slate-500">Lý do mở két:</span>{' '}
                                    <span className="font-medium text-slate-800">{vm.reason}</span>
                                  </div>
                                )}
                                {vm.unlockMode && (
                                  <div>
                                    <span className="text-slate-500">Hình thức mở:</span>{' '}
                                    <span className="font-medium text-slate-800">{vm.unlockMode}</span>
                                  </div>
                                )}
                                {vm.expiresAt && (
                                  <div>
                                    <span className="text-slate-500">Hiệu lực xem đến:</span>{' '}
                                    <span className="font-mono text-slate-700">
                                      {new Date(vm.expiresAt).toLocaleString('vi-VN')}
                                    </span>
                                  </div>
                                )}
                              </div>
                              {log.chiTiet && (
                                <div className="pt-1 border-t border-violet-200/60 font-mono text-[10px] text-slate-500 break-all">
                                  {log.chiTiet}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {log.noiDungChiTiet && (
                                <div className="font-semibold text-slate-800">{log.noiDungChiTiet}</div>
                              )}
                              <div className="text-slate-700 font-mono text-[11px] break-all">
                                {log.chiTiet ?? '—'}
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            <PaginationControls
              page={logPage}
              totalPages={totalLogPages}
              total={filteredLogs.length}
              pageSize={ADMIN_LIST_PAGE_SIZE}
              onPageChange={setLogPage}
              itemLabel="bản ghi kiểm toán"
            />
          </Card>
        </div>
      )}

      {/* MODAL: TẠO TÀI KHOẢN MỚI */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg p-6 bg-white shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Plus className="h-5 w-5 text-rose-600" />
                Thêm Tài Khoản Người Dùng Mới
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdd} autoComplete="off" className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700">Email đăng nhập (*)</label>
                <input
                  type="email"
                  name="admin_create_user_email"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  placeholder="VD: bs.nguyenvana@bvdongnai.vn"
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  className="w-full mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-rose-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700">Mật khẩu khởi tạo (*)</label>
                <input
                  type="text"
                  name="admin_create_user_password"
                  autoComplete="new-password"
                  required
                  value={addPassword}
                  onChange={(e) => setAddPassword(e.target.value)}
                  className="w-full mt-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-mono focus:border-rose-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  Mặc định gợi ý: <span className="font-mono font-bold">SmartBlood@2026</span>
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700">Vai trò trong hệ thống (*)</label>
                <select
                  value={addRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setAddRole(nextRole);
                    if (nextRole !== 'ADMIN') setAddIsApprover(false);
                    if (nextRole !== 'HOSPITAL_STAFF') setAddHospitalId('');
                  }}
                  className="w-full mt-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none cursor-pointer"
                >
                  <option value="REGISTERED_DONOR">1. USER (Người hiến) — Đăng ký tài khoản → Đăng ký hiến → Khai báo sức khỏe</option>
                  <option value="RED_CROSS_STAFF">2. HỘI CHỮ THẬP ĐỎ — Quản lý chiến dịch → Duyệt lịch → Check-in → Điều phối</option>
                  <option value="HOSPITAL_STAFF">3. BỆNH VIỆN — Khám → Sàng lọc → Quyết định → Giám sát &amp; In tem dán túi máu</option>
                  <option value="ADMIN">4. ADMIN — Lưu hồ sơ → Kiểm soát dữ liệu → Thống kê → Báo cáo</option>
                </select>
              </div>

              {addRole === 'HOSPITAL_STAFF' && (
                <div>
                  <label className="text-xs font-bold text-slate-700">Bệnh viện công tác (*)</label>
                  <select
                    value={addHospitalId}
                    onChange={(e) => setAddHospitalId(e.target.value)}
                    required={addRole === 'HOSPITAL_STAFF'}
                    className="w-full mt-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Chọn bệnh viện liên kết --</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.tenBenhVien}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Approver toggle - Chi ap dung cho tai khoan ADMIN de dam bao quy tac 4 mat */}
              {addRole === 'ADMIN' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="add-approver"
                    checked={addIsApprover}
                    onChange={(e) => setAddIsApprover(e.target.checked)}
                    className="h-4 w-4 mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <label htmlFor="add-approver" className="text-xs cursor-pointer">
                    <div className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-amber-600" />
                      Cấp quyền Lãnh đạo phê duyệt (Dual-Custody Approver)
                    </div>
                    <div className="text-amber-800 text-[11px] mt-0.5 leading-relaxed">
                      Cho phép tài khoản này nhận mã OTP và thực thi phê duyệt mở Két Máu Hiếm (Rh-) theo quy tắc kiểm soát 4 mắt.
                    </div>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingAdd}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {isSubmittingAdd ? 'Đang tạo...' : 'Xác nhận tạo tài khoản'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* MODAL: SỬA VAI TRÒ & PHÂN QUYỀN */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <Card className="w-full max-w-lg p-6 bg-white shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Edit2 className="h-5 w-5 text-slate-700" />
                Phân Quyền Tài Khoản
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitEdit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-700">Email tài khoản</label>
                <input
                  type="text"
                  disabled
                  value={editingUser.email}
                  className="w-full mt-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700 cursor-not-allowed"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700">Vai trò trong hệ thống (*)</label>
                <select
                  value={editRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as UserRole;
                    setEditRole(nextRole);
                    if (nextRole !== 'ADMIN') setEditIsApprover(false);
                    if (nextRole !== 'HOSPITAL_STAFF') setEditHospitalId('');
                  }}
                  className="w-full mt-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none cursor-pointer"
                >
                  <option value="REGISTERED_DONOR">1. USER (Người hiến) — Đăng ký tài khoản → Đăng ký hiến → Khai báo sức khỏe</option>
                  <option value="RED_CROSS_STAFF">2. HỘI CHỮ THẬP ĐỎ — Quản lý chiến dịch → Duyệt lịch → Check-in → Điều phối</option>
                  <option value="HOSPITAL_STAFF">3. BỆNH VIỆN — Khám → Sàng lọc → Quyết định → Giám sát &amp; In tem dán túi máu</option>
                  <option value="ADMIN">4. ADMIN — Lưu hồ sơ → Kiểm soát dữ liệu → Thống kê → Báo cáo</option>
                </select>
              </div>

              {editRole === 'HOSPITAL_STAFF' && (
                <div>
                  <label className="text-xs font-bold text-slate-700">Bệnh viện công tác (*)</label>
                  <select
                    value={editHospitalId}
                    onChange={(e) => setEditHospitalId(e.target.value)}
                    required={editRole === 'HOSPITAL_STAFF'}
                    className="w-full mt-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-rose-500 focus:outline-none cursor-pointer"
                  >
                    <option value="">-- Chọn bệnh viện liên kết --</option>
                    {hospitals.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.tenBenhVien}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Approver toggle - Chi ap dung cho tai khoan ADMIN */}
              {editRole === 'ADMIN' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="edit-approver"
                    checked={editIsApprover}
                    onChange={(e) => setEditIsApprover(e.target.checked)}
                    className="h-4 w-4 mt-0.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <label htmlFor="edit-approver" className="text-xs cursor-pointer">
                    <div className="font-bold text-amber-950 flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-amber-600" />
                      Cấp quyền Lãnh đạo phê duyệt (Dual-Custody Approver)
                    </div>
                    <div className="text-amber-800 text-[11px] mt-0.5 leading-relaxed">
                      Cho phép tài khoản này nhận mã OTP và phê duyệt mở Két Máu Hiếm (Rh-).
                    </div>
                  </label>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingEdit}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer shadow-sm"
                >
                  {isSubmittingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
