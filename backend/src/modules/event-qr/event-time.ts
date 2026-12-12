import type { EventStatus } from '../../types/domain.js';

const VIETNAM_OFFSET = '+07:00';
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const TIME_PARTS_REGEX = /(\d{2}):(\d{2})(?::(\d{2}))?/;

export interface EventTimingLike {
  ngayToChuc?: Date | string | null;
  gioKetThuc?: Date | string | null;
  trangThai?: string | null;
}

export function getTodayVnIsoDate(nowMs: number = Date.now()): string {
  return new Date(nowMs + VIETNAM_OFFSET_MS).toISOString().slice(0, 10);
}

function extractIsoDate(value?: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const trimmed = value.trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1]! : null;
}

function extractTimeHms(value?: Date | string | null): string {
  if (!value) return '23:59:59';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '23:59:59';
    return value.toISOString().slice(11, 19);
  }
  const match = TIME_PARTS_REGEX.exec(value.trim());
  if (!match) return '23:59:59';
  const hh = match[1]!;
  const mm = match[2]!;
  const ss = match[3] ?? '00';
  return `${hh}:${mm}:${ss}`;
}

export function getEventEndTimestampMs(event: EventTimingLike): number | null {
  const datePart = extractIsoDate(event.ngayToChuc);
  if (!datePart) return null;
  const timePart = extractTimeHms(event.gioKetThuc);
  const parsed = Date.parse(`${datePart}T${timePart}${VIETNAM_OFFSET}`);
  return Number.isNaN(parsed) ? null : parsed;
}

export function computeEffectiveEventStatus(
  event: EventTimingLike,
  nowMs: number = Date.now(),
): EventStatus {
  if (event.trangThai === 'CANCELLED') {
    return 'CANCELLED';
  }
  const eventDate = extractIsoDate(event.ngayToChuc);
  if (!eventDate) {
    if (
      event.trangThai === 'UPCOMING' ||
      event.trangThai === 'ACTIVE' ||
      event.trangThai === 'COMPLETED'
    ) {
      return event.trangThai;
    }
    return 'UPCOMING';
  }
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

export function isEventExpiredNow(event: EventTimingLike, nowMs: number = Date.now()): boolean {
  if (event.trangThai === 'COMPLETED' || event.trangThai === 'CANCELLED') {
    return true;
  }
  const endMs = getEventEndTimestampMs(event);
  if (endMs === null) return false;
  return nowMs > endMs;
}
