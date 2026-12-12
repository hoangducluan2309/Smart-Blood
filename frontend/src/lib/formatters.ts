const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const BARE_ISO_DATETIME_REGEX = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/;

export function parseServerDate(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = BARE_ISO_DATETIME_REGEX.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTimeVi(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = parseServerDate(value);
  if (!date) {
    return typeof value === 'string' ? value : fallback;
  }
  return date.toLocaleString('vi-VN', { timeZone: VIETNAM_TIMEZONE });
}

export function formatTimeVi(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = parseServerDate(value);
  if (!date) {
    return typeof value === 'string' ? value : fallback;
  }
  return date.toLocaleTimeString('vi-VN', { timeZone: VIETNAM_TIMEZONE });
}

export function formatDateVi(value?: string | Date | null, fallback = '—'): string {
  if (!value) return fallback;
  const date = parseServerDate(value);
  if (!date) {
    return typeof value === 'string' ? value : fallback;
  }
  return date.toLocaleDateString('vi-VN', { timeZone: VIETNAM_TIMEZONE });
}

export function formatNumberVi(value: number): string {
  return value.toLocaleString('vi-VN');
}

const INTERNAL_DONOR_EMAIL_REGEX = /^cccd-(\d{12})@donor\.smartblood\.local$/i;

export function formatAccountDisplay(email?: string | null): string {
  if (!email) return '';
  const match = INTERNAL_DONOR_EMAIL_REGEX.exec(email.trim());
  if (match) {
    return `CCCD: ${match[1]}`;
  }
  return email;
}
