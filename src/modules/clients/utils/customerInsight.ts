/**
 * How reliable a customer is, read from their own debts and payments.
 *
 * Worked out on the phone from the history it already has: no AI request, so
 * it shows offline, costs nothing and gives the same answer every time. Pure
 * (no React Native) so it is tested on its own.
 *
 * Payments pay off the oldest debts first, as a shop counts it (the same rule
 * as dueDate.ts). A debt is "on time" when it was paid off by its return date;
 * a debt with no return date is given DEFAULT_TERM_DAYS.
 */

export interface InsightTransaction {
  id: number;
  type: "debt" | "payment";
  amount: number;
  /** ISO date or date-time; only the day is used. */
  date: string;
  dueDate?: string | null;
}

export type InsightLevel = "new" | "good" | "fair" | "risky";
export type InsightMonthState = "ok" | "late" | "none";

export interface CustomerInsight {
  level: InsightLevel;
  /** 1–5 for the meter; 0 for a new customer. */
  score: number;
  /** Debts whose outcome is known: paid off, or unpaid past their date. */
  settledCount: number;
  onTimeCount: number;
  /** Average days from a debt to its payoff; null when none is paid off yet. */
  averagePayDays: number | null;
  /** Days the oldest overdue debt is past its date; 0 when nothing is overdue. */
  overdueDays: number;
  /** Every debt ever given, added up. */
  totalTaken: number;
  /** Whole months since the first record; null with no records. */
  monthsAsCustomer: number | null;
  /** The last 6 calendar months, oldest first: month 0–11 and how it went. */
  months: { month: number; state: InsightMonthState }[];
  isBlacklisted: boolean;
}

export const DEFAULT_TERM_DAYS = 30;
/** Fewer settled debts than this and the customer is "new": no level yet. */
export const MIN_SETTLED_FOR_LEVEL = 2;

function dayOf(value: string): string {
  return value.slice(0, 10);
}

function utc(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

function addDays(day: string, days: number): string {
  return new Date(utc(day) + days * 86_400_000).toISOString().slice(0, 10);
}

interface DebtOutcome {
  date: string;
  due: string;
  paidOn: string | null;
}

function replay(transactions: readonly InsightTransaction[]): DebtOutcome[] {
  const ordered = [...transactions]
    .filter((tx) => tx.amount > 0 && /^\d{4}-\d{2}-\d{2}/.test(tx.date))
    .sort((a, b) => dayOf(a.date).localeCompare(dayOf(b.date)) || a.id - b.id);
  const open: { outcome: DebtOutcome; left: number }[] = [];
  const outcomes: DebtOutcome[] = [];
  for (const tx of ordered) {
    const day = dayOf(tx.date);
    if (tx.type === "debt") {
      const due = tx.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(tx.dueDate)
        ? tx.dueDate
        : addDays(day, DEFAULT_TERM_DAYS);
      const outcome: DebtOutcome = { date: day, due, paidOn: null };
      outcomes.push(outcome);
      open.push({ outcome, left: tx.amount });
      continue;
    }
    let paid = tx.amount;
    while (paid > 0.000001 && open.length > 0) {
      const first = open[0];
      const covered = Math.min(paid, first.left);
      first.left -= covered;
      paid -= covered;
      if (first.left <= 0.000001) {
        first.outcome.paidOn = day;
        open.shift();
      }
    }
  }
  return outcomes;
}

export function computeCustomerInsight(
  transactions: readonly InsightTransaction[],
  today: string,
  isBlacklisted = false,
): CustomerInsight {
  const outcomes = replay(transactions);
  let settledCount = 0;
  let onTimeCount = 0;
  let paidDays = 0;
  let paidCount = 0;
  let overdueDays = 0;
  const monthState = new Map<string, InsightMonthState>();

  for (const debt of outcomes) {
    let late: boolean | null = null;
    if (debt.paidOn) {
      late = debt.paidOn > debt.due;
      paidDays += Math.max(0, daysBetween(debt.date, debt.paidOn));
      paidCount += 1;
    } else if (today > debt.due) {
      late = true;
      overdueDays = Math.max(overdueDays, daysBetween(debt.due, today));
    }
    if (late === null) continue;
    settledCount += 1;
    if (!late) onTimeCount += 1;
    // A debt counts in the month it was due (or paid, if paid early).
    const key = (debt.paidOn && !late ? debt.paidOn : debt.due).slice(0, 7);
    if (late) monthState.set(key, "late");
    else if (monthState.get(key) !== "late") monthState.set(key, "ok");
  }

  const [ty, tm] = today.split("-").map(Number);
  const months: CustomerInsight["months"] = [];
  for (let back = 5; back >= 0; back -= 1) {
    const index = (ty * 12 + (tm - 1) - back);
    const year = Math.floor(index / 12);
    const month = index % 12;
    const key = `${year}-${String(month + 1).padStart(2, "0")}`;
    months.push({ month, state: monthState.get(key) ?? "none" });
  }

  const totalTaken = transactions.reduce(
    (sum, tx) => (tx.type === "debt" && tx.amount > 0 ? sum + tx.amount : sum),
    0,
  );
  const firstDay = outcomes[0]?.date ??
    [...transactions].map((tx) => dayOf(tx.date)).sort()[0];
  const monthsAsCustomer = firstDay
    ? Math.max(0, Math.floor(daysBetween(firstDay, today) / 30))
    : null;

  const ratio = settledCount > 0 ? onTimeCount / settledCount : 0;
  let level: InsightLevel;
  let score: number;
  if (isBlacklisted || overdueDays > 30) {
    level = "risky";
    score = 1;
  } else if (settledCount < MIN_SETTLED_FOR_LEVEL) {
    level = overdueDays > 0 ? "fair" : "new";
    score = overdueDays > 0 ? 3 : 0;
  } else if (ratio >= 0.8 && overdueDays === 0) {
    level = "good";
    score = ratio === 1 && settledCount >= 5 ? 5 : 4;
  } else if (ratio >= 0.5 && overdueDays <= 14) {
    level = "fair";
    score = 3;
  } else {
    level = "risky";
    score = 2;
  }

  return {
    level,
    score,
    settledCount,
    onTimeCount,
    averagePayDays: paidCount > 0 ? Math.round(paidDays / paidCount) : null,
    overdueDays,
    totalTaken,
    monthsAsCustomer,
    months,
    isBlacklisted,
  };
}
