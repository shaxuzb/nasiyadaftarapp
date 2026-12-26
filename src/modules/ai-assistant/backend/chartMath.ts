import type { AnalysisInsight, DebtMetrics, AnalysisOverview, DebtPoint } from "./aiContract";

/**
 * The debt chart's sums, apart from the drawing (no React Native) so they are
 * tested on their own. The app has no vector drawing, so a line is made of
 * turned strips and a dotted one of small circles.
 */

export interface Spot {
  x: number;
  y: number;
}

export type AmountUnit = "million" | "thousand" | null;

const DIVISOR = { million: 1_000_000, thousand: 1_000 } as const;

/** What large amounts are counted in, so that they fit: 228 400 000 is "228,4 mln". */
export function amountUnit(largest: number): AmountUnit {
  if (largest >= DIVISOR.million) return "million";
  return largest >= 10_000 ? "thousand" : null;
}

/** To one decimal: enough to tell amounts apart, short enough for a tile. */
export function inUnit(amount: number, unit: AmountUnit): number {
  return unit ? Math.round((amount / DIVISOR[unit]) * 10) / 10 : amount;
}

export interface DebtLines {
  past: Spot[];
  /** Both start from today. */
  pace: Spot[];
  plan: Spot[];
  /** Under each point, past ones first. */
  dates: { x: number; date: string }[];
  /** Which of the dates is today. */
  today: number;
}

/** Every point gets the same step, whatever the month's length. */
export function debtLines(
  history: DebtPoint[],
  { pace, plan }: NonNullable<AnalysisInsight["forecast"]>,
  { width, height }: { width: number; height: number },
): DebtLines {
  const steps = history.length - 1 + Math.max(pace.length, plan.length);
  const top = Math.max(1, ...[...history, ...pace, ...plan].map(({ amount }) => amount));
  const spot = (amount: number, index: number): Spot => ({
    x: steps > 0 ? (index / steps) * width : 0,
    y: height - (amount / top) * height,
  });
  const past = history.map(({ amount }, index) => spot(amount, index));
  const today = past.length - 1;
  const ahead = (line: DebtPoint[]) =>
    line.length ? [past[today], ...line.map(({ amount }, index) => spot(amount, today + 1 + index))] : [];
  const longest = pace.length >= plan.length ? pace : plan;
  return {
    past,
    pace: ahead(pace),
    plan: ahead(plan),
    dates: [...history, ...longest].map(({ date }, index) => ({ date, x: spot(0, index).x })),
    today,
  };
}

export interface Strip {
  /** The strip's middle. */
  x: number;
  y: number;
  length: number;
  /** Radians. */
  angle: number;
}

export function strips(line: Spot[]): Strip[] {
  return line.slice(1).map((end, index) => {
    const start = line[index];
    return {
      x: (start.x + end.x) / 2,
      y: (start.y + end.y) / 2,
      length: Math.hypot(end.x - start.x, end.y - start.y),
      angle: Math.atan2(end.y - start.y, end.x - start.x),
    };
  });
}

/** Evenly spaced along the whole line, corners included. */
export function dots(line: Spot[], gap: number): Spot[] {
  const found: Spot[] = [];
  let next = gap;
  let walked = 0;
  for (let index = 1; index < line.length; index += 1) {
    const [start, end] = [line[index - 1], line[index]];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    while (length > 0 && next <= walked + length) {
      const share = (next - walked) / length;
      found.push({ x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share });
      next += gap;
    }
    walked += length;
  }
  return found;
}

/** The shade under a line, as thin columns: where each starts and its top. */
export function columns(line: Spot[], width: number): Spot[] {
  if (line.length < 2) return [];
  const found: Spot[] = [];
  let part = 1;
  const end = line[line.length - 1].x;
  for (let x = line[0].x; x < end; x += width) {
    const middle = Math.min(x + width / 2, end);
    while (part < line.length - 1 && line[part].x < middle) part += 1;
    const [from, to] = [line[part - 1], line[part]];
    found.push({ x, y: from.y + ((to.y - from.y) * (middle - from.x)) / (to.x - from.x || 1) });
  }
  return found;
}

/** Two labels beside the ends of the lines, moved apart when they would touch. */
export function apart(first: number, second: number, room: number, height: number): [number, number] {
  const missing = room - Math.abs(first - second);
  if (missing <= 0) return [first, second];
  const middle = Math.min(Math.max((first + second) / 2, room / 2), height - room / 2);
  return first <= second ? [middle - room / 2, middle + room / 2] : [middle + room / 2, middle - room / 2];
}

/** Whole days from one "YYYY-MM-DD" to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export interface NextLate {
  date: string;
  daysLeft: number;
  /** The shop's own term, when the whole debt runs on it: how much of it is gone, 0–1. */
  term: { days: number; gone: number } | null;
}

/** Nothing is late yet: the day some of it will be, if it is not paid. */
export function nextLate(metrics: DebtMetrics, overview: AnalysisOverview | null, today: string): NextLate | null {
  if (metrics.overdueAmount > 0 || !overview?.insight) return null;
  const ahead = overview.insight.overdueIfUnpaid.filter(({ date, amount }) => date > today && amount > 0);
  if (!ahead.length) return null;
  const daysLeft = daysBetween(today, ahead[0].date);
  const days = overview.assumedTermDays;
  // Said only when it is the one term there is: a debt with its own return day has another.
  const whole = ahead.length === 1 && days !== null && days > 0 && daysLeft <= days && overview.openWithoutDueDate >= metrics.totalDebt;
  return { date: ahead[0].date, daysLeft, term: whole ? { days, gone: (days - daysLeft) / days } : null };
}
