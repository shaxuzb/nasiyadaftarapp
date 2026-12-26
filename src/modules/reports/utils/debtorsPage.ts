/**
 * GET /api/reports/debtors, read defensively: a row that cannot be opened is
 * dropped, a missing number is 0. Pure: tested on its own.
 */

export type DebtorType = "top" | "overdue";

export interface Debtor {
  clientId: number;
  fullName: string;
  phoneNumber: string;
  balance: number;
  /** The part of the balance past its date; 0 when nothing is late. */
  overdueAmount: number;
  overdueDays: number;
}

export interface DebtorsPage {
  topCount: number;
  overdueCount: number;
  totalDebt: number;
  totalOverdue: number;
  currency: string | null;
  debtors: Debtor[];
  /** Null once everything is loaded. */
  nextPage: number | null;
}

/** The most rows one request brings: the server allows up to 100. */
export const DEBTORS_PAGE_SIZE = 50;

type Item = Record<string, unknown>;

function record(value: unknown): Item {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Item) : {};
}

function amount(value: unknown): number {
  const number = typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : 0;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function count(value: unknown): number {
  return Math.max(0, Math.trunc(amount(value)));
}

function readDebtor(value: unknown): Debtor | null {
  const item = record(value);
  const clientId = amount(item.clientId);
  const fullName = text(item.fullName);
  if (!Number.isSafeInteger(clientId) || clientId <= 0 || !fullName) return null;
  return {
    clientId,
    fullName,
    phoneNumber: text(item.phoneNumber),
    balance: amount(item.balance),
    overdueAmount: Math.max(0, amount(item.overdueAmount)),
    overdueDays: count(item.overdueDays),
  };
}

/** The rows' field has no agreed name yet; the app's other lists use these. */
function rowsOf(body: Item): unknown[] {
  for (const key of ["items", "results", "debtors", "clients", "data"]) {
    const value = body[key];
    if (Array.isArray(value)) return value;
  }
  throw new Error("Invalid debtors response");
}

export function readDebtorsPage(input: unknown, type: DebtorType, page: number): DebtorsPage {
  const body = record(input);
  const rows = rowsOf(body);
  const topCount = count(body.topCount);
  const overdueCount = count(body.overdueCount);
  const total = type === "top" ? topCount : overdueCount;
  return {
    topCount,
    overdueCount,
    totalDebt: amount(body.totalDebt),
    totalOverdue: amount(body.totalOverdue),
    currency: text(body.currency) || null,
    debtors: rows.flatMap((row) => readDebtor(row) ?? []),
    // By the rows sent, not the rows kept: a dropped one must not add a page.
    nextPage: rows.length > 0 && page * DEBTORS_PAGE_SIZE < total ? page + 1 : null,
  };
}

/** All loaded pages as one list; someone may move between pages meanwhile. */
export function joinDebtors(pages: readonly (DebtorsPage | null)[]): Debtor[] {
  const seen = new Set<number>();
  return pages.flatMap((page) => page?.debtors ?? []).filter(({ clientId }) => !seen.has(clientId) && seen.add(clientId));
}
