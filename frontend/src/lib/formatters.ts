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

const EVENT_TIME_PARTS_REGEX = /(\d{2}):(\d{2})(?::(\d{2}))?/;
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;

export type EffectiveEventStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export function getTodayVnIsoDate(nowMs: number = Date.now()): string {
  return new Date(nowMs + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

export function formatEventTimeShort(value?: string | null): string {
  if (!value) return '--:--';
  const match = EVENT_TIME_PARTS_REGEX.exec(value.trim());
  return match ? `${match[1]}:${match[2]}` : value.slice(0, 5);
}

export function getEventEndTimestampMs(event: {
  ngayToChuc?: string | null;
  gioKetThuc?: string | null;
}): number | null {
  if (!event.ngayToChuc) return null;
  const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(event.ngayToChuc.trim());
  if (!dateMatch) return null;
  const timeMatch = event.gioKetThuc ? EVENT_TIME_PARTS_REGEX.exec(event.gioKetThuc.trim()) : null;
  const hh = timeMatch ? timeMatch[1] : '23';
  const mm = timeMatch ? timeMatch[2] : '59';
  const ss = timeMatch?.[3] ?? (timeMatch ? '00' : '59');
  const parsed = Date.parse(`${dateMatch[1]}T${hh}:${mm}:${ss}+07:00`);
  return Number.isNaN(parsed) ? null : parsed;
}

export function computeEffectiveEventStatus(
  event: {
    ngayToChuc?: string | null;
    gioKetThuc?: string | null;
    trangThai?: string | null;
  },
  nowMs: number = Date.now(),
): EffectiveEventStatus {
  if (event.trangThai === 'CANCELLED') {
    return 'CANCELLED';
  }
  const dateMatch = event.ngayToChuc ? /^(\d{4}-\d{2}-\d{2})/.exec(event.ngayToChuc.trim()) : null;
  if (!dateMatch) {
    if (
      event.trangThai === 'UPCOMING' ||
      event.trangThai === 'ACTIVE' ||
      event.trangThai === 'COMPLETED'
    ) {
      return event.trangThai;
    }
    return 'UPCOMING';
  }
  const eventDate = dateMatch[1];
  const todayVn = getTodayVnIsoDate(nowMs);
  if (todayVn < eventDate) {
    return 'UPCOMING';
  }
  if (todayVn > eventDate) {
    return 'COMPLETED';
  }
  const endMs = getEventEndTimestampMs(event);
  if (endMs !== null && nowMs > endMs) {
    return 'COMPLETED';
  }
  return 'ACTIVE';
}

export function isEventExpired(
  event: {
    ngayToChuc?: string | null;
    gioKetThuc?: string | null;
    trangThai?: string | null;
  },
  nowMs: number = Date.now(),
): boolean {
  const status = computeEffectiveEventStatus(event, nowMs);
  return status === 'COMPLETED' || status === 'CANCELLED';
}
