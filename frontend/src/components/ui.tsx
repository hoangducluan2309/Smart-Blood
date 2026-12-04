import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function Card({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={clsx('rounded-lg border border-slate-200 bg-white shadow-none', className)}
    >
      {children}
    </div>
  );
}

export function PaginationControls({
  page,
  totalPages,
  total,
  pageSize,
  onPageChange,
  itemLabel,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel: string;
}) {
  if (totalPages <= 1) return null;

  const firstPage = Math.max(1, Math.min(page - 2, totalPages - 4));
  const lastPage = Math.min(totalPages, firstPage + 4);
  const pages = Array.from({ length: lastPage - firstPage + 1 }, (_, index) => firstPage + index);
  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, total);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
      <p className="text-xs text-slate-500">
        Hiển thị {firstItem}–{lastItem} trong {total} {itemLabel}
      </p>
      <nav className="flex items-center gap-1" aria-label={`Phân trang ${itemLabel}`}>
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          aria-label="Trang trước"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pages.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => onPageChange(pageNumber)}
            aria-current={page === pageNumber ? 'page' : undefined}
            className={`min-w-8 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
              page === pageNumber
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {pageNumber}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page === totalPages}
          aria-label="Trang sau"
          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}

export function Badge({
  children,
  tone = 'slate',
}: {
  children: ReactNode;
  tone?: 'slate' | 'red' | 'amber' | 'emerald' | 'blue' | 'purple';
}) {
  const styles: Record<string, string> = {
    slate: 'bg-slate-100 text-slate-700 border-slate-200',
    red: 'bg-rose-100 text-rose-800 border-rose-200',
    amber: 'bg-amber-100 text-amber-900 border-amber-200',
    emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    blue: 'bg-sky-100 text-sky-800 border-sky-200',
    purple: 'bg-violet-100 text-violet-800 border-violet-200',
  };
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium',
        styles[tone],
      )}
    >
      {children}
    </span>
  );
}

export function StepBadge({ step }: { step: string }) {
  const map: Record<string, { label: string; tone: 'slate' | 'red' | 'amber' | 'emerald' | 'blue' }> = {
    CHO_KHAM: { label: 'Chờ khám lâm sàng', tone: 'slate' },
    CHO_XET_NGHIEM: { label: 'Chờ xét nghiệm', tone: 'amber' },
    CHO_LAY_MAU: { label: 'Chờ lấy máu', tone: 'slate' },
    HOAN_THANH: { label: 'Hoàn thành', tone: 'emerald' },
    TAM_HOAN: { label: 'Tạm hoãn', tone: 'red' },
  };
  const info = map[step] ?? { label: step, tone: 'slate' };
  return <Badge tone={info.tone}>{info.label}</Badge>;
}

export function Alert({
  tone = 'error',
  title,
  message,
}: {
  tone?: 'error' | 'success' | 'warning' | 'info';
  title?: string;
  message: string;
}) {
  const styles: Record<string, string> = {
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    info: 'border-sky-200 bg-sky-50 text-sky-800',
  };
  return (
    <div className={clsx('rounded-xl border px-4 py-3 text-sm', styles[tone])}>
      {title && <div className="font-semibold mb-0.5">{title}</div>}
      <div>{message}</div>
    </div>
  );
}

export function BloodGroupPill({ group, rh }: { group: string; rh: string }) {
  const groupStyles: Record<string, string> = {
    'O+': 'border-rose-300 bg-rose-50 text-rose-800',
    'O-': 'border-red-300 bg-red-50 text-red-800',
    'A+': 'border-sky-300 bg-sky-50 text-sky-800',
    'A-': 'border-blue-300 bg-blue-50 text-blue-800',
    'B+': 'border-emerald-300 bg-emerald-50 text-emerald-800',
    'B-': 'border-teal-300 bg-teal-50 text-teal-800',
    'AB+': 'border-violet-300 bg-violet-50 text-violet-800',
    'AB-': 'border-fuchsia-300 bg-fuchsia-50 text-fuchsia-800',
  };
  const bloodGroup = `${group}${rh}`;

  return (
    <span
      className={`inline-flex items-center justify-center rounded border px-2 py-0.5 text-xs font-semibold tracking-tight tabular-nums ${groupStyles[bloodGroup] ?? 'border-slate-300 bg-slate-100 text-slate-800'}`}
    >
      {group}
      {rh}
    </span>
  );
}
