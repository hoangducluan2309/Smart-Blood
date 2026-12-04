export function formatDateTimeVi(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : fallback;
  }
  return date.toLocaleString('vi-VN');
}

export function formatDateVi(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : fallback;
  }
  return date.toLocaleDateString('vi-VN');
}

export function formatNumberVi(value: number): string {
  return value.toLocaleString('vi-VN');
}
