const READ_NOTIF_PREFIX = 'smartblood_read_notifications_v1:';
const DISMISSED_BANNER_PREFIX = 'smartblood_dismissed_sos_banners_v1:';
const MAX_STORED_READ_IDS = 300;
const MAX_STORED_BANNER_IDS = 100;

function normalizeKey(id: string): string {
  return id.trim().toLowerCase();
}

function readIdList(storageKey: string): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map(normalizeKey);
  } catch {
    return [];
  }
}

function appendIdList(storageKey: string, ids: readonly string[], maxItems: number): Set<string> {
  const existing = readIdList(storageKey);
  const merged = [...existing];
  const seen = new Set(existing);

  for (const raw of ids) {
    const normalized = normalizeKey(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    merged.push(normalized);
  }

  const trimmed = merged.length > maxItems ? merged.slice(merged.length - maxItems) : merged;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-mode errors
  }
  return new Set(trimmed);
}

export function getReadNotificationIds(userId?: string | null): Set<string> {
  if (!userId) return new Set();
  return new Set(readIdList(`${READ_NOTIF_PREFIX}${normalizeKey(userId)}`));
}

export function isNotificationRead(userId: string | null | undefined, notificationId: string): boolean {
  if (!userId || !notificationId) return false;
  return getReadNotificationIds(userId).has(normalizeKey(notificationId));
}

export function markNotificationIdsRead(
  userId: string | null | undefined,
  notificationIds: readonly string[],
): Set<string> {
  if (!userId || notificationIds.length === 0) return getReadNotificationIds(userId);
  return appendIdList(
    `${READ_NOTIF_PREFIX}${normalizeKey(userId)}`,
    notificationIds,
    MAX_STORED_READ_IDS,
  );
}

export function getDismissedSosBannerIds(userId?: string | null): Set<string> {
  if (!userId) return new Set();
  return new Set(readIdList(`${DISMISSED_BANNER_PREFIX}${normalizeKey(userId)}`));
}

export function dismissSosBannerIds(
  userId: string | null | undefined,
  emergencyIds: readonly string[],
): Set<string> {
  if (!userId || emergencyIds.length === 0) return getDismissedSosBannerIds(userId);
  return appendIdList(
    `${DISMISSED_BANNER_PREFIX}${normalizeKey(userId)}`,
    emergencyIds,
    MAX_STORED_BANNER_IDS,
  );
}
