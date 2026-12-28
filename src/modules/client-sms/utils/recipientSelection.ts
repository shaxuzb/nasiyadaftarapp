export interface SmsRecipientEligibility {
  id: number;
  canSend: boolean;
  phone: string;
  nextSmsAvailableDate?: string;
  smsSentToday?: boolean;
}

export function isSmsRecipientSelectable(
  item: SmsRecipientEligibility,
): boolean {
  return item.canSend && !item.nextSmsAvailableDate && !item.smsSentToday && Boolean(item.phone.trim());
}

export function toggleRecipientSelection(selection: Set<number>, id: number) {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/**
 * Everyone an SMS can go to, in the list's order and no more than the SMS
 * left. Null: no limit, or none known.
 */
export function selectEligibleRecipients(
  items: readonly SmsRecipientEligibility[],
  limit: number | null = null,
) {
  const ids = items.filter(isSmsRecipientSelectable).map((item) => item.id);
  return new Set(limit === null ? ids : ids.slice(0, Math.max(0, limit)));
}

/** Those past their date, the longest late first, so a small limit reaches them first. */
export function overdueRecipients<T extends { overdueAmount: number; overdueDays: number }>(items: readonly T[]): T[] {
  return items
    .filter((item) => item.overdueAmount > 0)
    .sort((a, b) => b.overdueDays - a.overdueDays || b.overdueAmount - a.overdueAmount);
}

/**
 * The recipients with the given clients marked as having had today's SMS.
 * Returns the same array when none of them is on this page, so an untouched
 * cached page keeps its identity and nothing re-renders for it.
 */
export function markRecipientsSentToday<
  T extends { id: number; canSend: boolean; smsSentToday: boolean },
>(recipients: T[], ids: ReadonlySet<number>): T[] {
  if (!recipients.some((recipient) => ids.has(recipient.id))) return recipients;
  return recipients.map((recipient) =>
    ids.has(recipient.id)
      ? { ...recipient, smsSentToday: true, canSend: false }
      : recipient,
  );
}

export function reconcileRecipientSelection(
  _selection: Set<number>,
  _visible: Set<number>,
) {
  return new Set<number>();
}
