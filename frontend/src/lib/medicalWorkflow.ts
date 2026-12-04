export function selectActiveQueueItem<T extends { checkInId: string }>(
  items: T[],
  preferredCheckInId?: string,
  currentItem?: T | null,
): T | null {
  return (
    (preferredCheckInId
      ? items.find((item) => item.checkInId === preferredCheckInId)
      : undefined) ??
    (currentItem
      ? items.find((item) => item.checkInId === currentItem.checkInId)
      : undefined) ??
    items[0] ??
    null
  );
}
