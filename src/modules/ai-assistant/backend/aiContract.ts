/**
 * The backend assistant's answers, read into what the screens need. Pure (no
 * React Native) so it is tested on its own. The backend never saves anything:
 * a voice answer is a suggestion for the form, an analysis is information.
 */

export type VoiceWarning =
  | "currency"
  | "overBalance"
  | "duePayment"
  | "dueBefore"
  | "amountUnsure"
  | "amountLarge"
  | "amountSmall"
  | "balanceSide";

export interface VoiceClient {
  id: number;
  fullName: string;
  currentBalance: number;
}

/** "Yangi mijoz ..." was said: the add-customer form, filled in. */
export interface VoiceNewClient {
  fullName: string;
  /** "+998..." when a number was understood, else "". */
  phone: string;
  /** Positive: the customer owes it; negative: the shop owes the customer. */
  initialBalance: number | null;
  note: string;
  /** The customer create's uuid (not the debt's: that is the proposal's own). */
  idempotencyKey: string | null;
}

/** AI actions of the plan: speech and analyses together, for all the owner's shops. */
export interface AiQuota {
  limit: number;
  remaining: number;
  /** The day it renews, "YYYY-MM-DD". */
  periodEnd: string | null;
}

export interface VoiceProposal {
  /** "client": a new customer was described; otherwise a debt or payment. */
  kind: "transaction" | "client";
  transcript: string;
  /** One sentence: how the assistant took it. Empty when it did not say. */
  understood: string;
  /** What the assistant asks back, or empty. */
  question: string;
  /** The question is which customer it is: picking one answers it. */
  asksClient: boolean;
  /** The name was heard a little differently: the matched customer needs a look. */
  nameUnsure: boolean;
  /**
   * Sent as the write's uuid when the user confirms it: pressing twice or
   * sending again never makes a second record.
   */
  idempotencyKey: string | null;
  /** "Took a 2 mln TV, paid 300 thousand": amount is the 1.7 mln left owing. */
  purchaseAmount: number | null;
  paidAmount: number | null;
  /** "Paid off what is left": the amount goes with the customer's balance. */
  fullPayoff: boolean;
  /**
   * "Paid off what is left": the amount is the balance the server saw. Sent as
   * expectedBalance, so a balance that changed meanwhile writes nothing (409).
   */
  expectedBalance: number | null;
  /** Filled for a new customer, and for a debt to someone not in the list. */
  newClient: VoiceNewClient | null;
  /** Customers who already have the phone number said for a new customer. */
  phoneMatches: VoiceClient[];
  /** The server's own words for what is worth checking, not covered by warnings. */
  notes: string[];
  /** null: neither a debt nor a payment was said; the user picks. */
  type: "debt" | "payment" | null;
  /** null when not said, or said in another currency. */
  amount: number | null;
  note: string;
  dueDate: string | null;
  client:
    | { status: "matched"; client: VoiceClient }
    | { status: "choose"; candidates: VoiceClient[]; name: string }
    | { status: "notFound"; name: string }
    | { status: "noName" };
  warnings: VoiceWarning[];
  /** What is left after this action; null when the server did not say. */
  quota: AiQuota | null;
}

const WARNINGS: Record<string, VoiceWarning> = {
  currency_mismatch: "currency",
  payment_exceeds_balance: "overBalance",
  due_date_ignored_for_payment: "duePayment",
  due_date_before_transaction: "dueBefore",
  amount_ambiguous: "amountUnsure",
  amount_ambiguous_scale: "amountUnsure",
  amount_unusually_large: "amountLarge",
  amount_too_small_for_uzs: "amountSmall",
  opening_balance_direction_unclear: "balanceSide",
};
/**
 * Not shown as a note: nothing for the user to do, or shown another way
 * (the purchase breakdown, the paid-off line, the duplicate list).
 */
const QUIET = new Set([
  "currency_assumed_organization",
  "remainder_computed",
  "full_payoff_amount_from_balance",
  "client_possible_duplicate",
  "client_phone_exists",
  "empty_text",
  "ai_question",
  "client_name_similar",
]);
/** These speak about the amount said: once it is edited they no longer hold. */
const AMOUNT_WARNINGS = new Set<VoiceWarning>(["overBalance", "amountUnsure", "amountLarge", "amountSmall"]);

export function activeWarnings(warnings: VoiceWarning[], said: number | null, now: number): VoiceWarning[] {
  return warnings.filter((warning) => {
    if (warning === "currency") return now <= 0;
    return !AMOUNT_WARNINGS.has(warning) || said === now;
  });
}

type Raw = Record<string, unknown>;
const record = (value: unknown): Raw => (value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {});
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const numberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);

/** Null when there is nothing to show: an older server, or no limit on the plan. */
export function readQuota(value: unknown): AiQuota | null {
  const raw = record(value);
  const limit = numberOrNull(raw.limit);
  if (limit === null || limit < 0) return null;
  const remaining = numberOrNull(raw.remaining) ?? limit - (numberOrNull(raw.used) ?? 0);
  const end = text(raw.periodEnd).slice(0, 10);
  return {
    limit,
    remaining: Math.min(limit, Math.max(0, Math.trunc(remaining))),
    periodEnd: /^\d{4}-\d{2}-\d{2}$/.test(end) ? end : null,
  };
}

function client(value: unknown): VoiceClient | null {
  const raw = record(value);
  const id = numberOrNull(raw.id);
  const fullName = text(raw.fullName);
  return id === null || !fullName ? null : { id, fullName, currentBalance: numberOrNull(raw.currentBalance) ?? 0 };
}

function newClient(value: unknown, otherCurrency: boolean): VoiceNewClient | null {
  const raw = record(value);
  const fullName = text(raw.fullName);
  if (!fullName) return null;
  const phone = text(raw.phoneNumber);
  return {
    fullName,
    phone: /^\+998\d{9}$/.test(phone) ? phone : "",
    // Never converted, like the amount of a debt.
    initialBalance: otherCurrency ? null : numberOrNull(raw.initialBalance) || null,
    note: text(raw.note).slice(0, 250),
    idempotencyKey: text(raw.idempotencyKey) || null,
  };
}

export function readVoiceProposal(value: unknown, today: string): VoiceProposal {
  const raw = record(value);
  const codes = list(raw.warnings).map(String);
  const messages = list(raw.warningMessages).map(text);
  const positive = (field: unknown) => {
    const n = numberOrNull(field);
    return n !== null && n > 0 ? n : null;
  };
  const type = raw.formType === "debt" || raw.formType === "payment" ? raw.formType : null;
  const amount = numberOrNull(raw.amount);
  const due = text(raw.dueDate).slice(0, 10);
  const said = record(raw.client);
  const name = text(said.suggestedName);
  const matched = client(said.matched);
  const candidates = list(said.candidates).map(client).filter((item): item is VoiceClient => item !== null);
  const isClient = raw.formType === "client";
  const question = text(raw.question) || (messages[codes.indexOf("ai_question")] ?? "");
  const missing = list(raw.missingFields).map(String);
  const fullPayoff = raw.fullPayoff === true && type === "payment";
  return {
    kind: isClient ? "client" : "transaction",
    transcript: text(raw.transcript),
    understood: text(raw.understood),
    question,
    asksClient: question !== "" && (candidates.length > 1 || missing.includes("client") || missing.includes("clientName")),
    nameUnsure: codes.includes("client_name_similar"),
    idempotencyKey: text(raw.idempotencyKey) || null,
    purchaseAmount: positive(raw.purchaseAmount),
    paidAmount: positive(raw.paidAmount),
    fullPayoff,
    expectedBalance: fullPayoff ? numberOrNull(raw.expectedBalance) : null,
    newClient: newClient(raw.newClient, codes.includes("currency_mismatch")),
    phoneMatches: list(said.phoneMatches).map(client).filter((item): item is VoiceClient => item !== null),
    notes: [...new Set(codes.flatMap((code, index) => (WARNINGS[code] || QUIET.has(code) || !messages[index] || messages[index] === question ? [] : [messages[index]])))],
    type,
    // Never converted: an amount in another currency is typed by the user.
    amount: amount !== null && amount > 0 && !codes.includes("currency_mismatch") ? amount : null,
    note: text(raw.description).slice(0, 250),
    dueDate: type !== "payment" && /^\d{4}-\d{2}-\d{2}$/.test(due) && due >= today ? due : null,
    client:
      // Asked "this one or that one?": the customer is not settled yet.
      said.status === "matched" && matched && !(question && candidates.length > 1)
        ? { status: "matched", client: matched }
        : candidates.length
          ? { status: "choose", candidates, name }
          : name
            ? { status: "notFound", name }
            : { status: "noName" },
    warnings: [...new Set(codes.map((code) => WARNINGS[code]).filter(Boolean))],
    quota: readQuota(raw.quota),
  };
}

/** Nothing in it to fill a form with. */
export function isEmptyProposal(proposal: VoiceProposal): boolean {
  if (proposal.kind === "client") return proposal.newClient === null;
  return !proposal.question && proposal.amount === null && proposal.client.status === "noName" && !proposal.note && !proposal.dueDate && !proposal.warnings.includes("currency");
}

/**
 * The user said which customer it is: everything else that was heard stays.
 * "Paid off what is left" follows that customer's own balance.
 */
export function withClient(proposal: VoiceProposal, client: VoiceClient): VoiceProposal {
  const before = proposal.client.status === "matched" ? proposal.client.client.id : null;
  const picked: VoiceProposal = {
    ...proposal,
    client: { status: "matched", client },
    question: proposal.asksClient ? "" : proposal.question,
    asksClient: false,
    nameUnsure: false,
    // The sentence names the customer it was first taken for.
    understood: before !== null && before !== client.id ? "" : proposal.understood,
  };
  if (!proposal.fullPayoff || before === client.id) return picked;
  const left = client.currentBalance > 0 ? client.currentBalance : null;
  const wasAll = proposal.amount === null || proposal.amount === proposal.expectedBalance;
  return { ...picked, amount: wasAll ? left : proposal.amount, expectedBalance: wasAll ? left : null };
}

/** What is still to be answered in a form already open for this customer. */
export function openQuestion(
  proposal: VoiceProposal,
  customerId: number,
  amount: number,
): { text: string; candidates: VoiceClient[] } | null {
  const { question, client: said } = proposal;
  if (!question) return null;
  if (proposal.asksClient) {
    // The form has its customer: only a different one is still a question.
    if (said.status !== "choose" || said.candidates.some(({ id }) => id === customerId)) return null;
    return { text: question, candidates: said.candidates };
  }
  // It was missing and has been typed in since.
  return proposal.amount === null && amount > 0 ? null : { text: question, candidates: [] };
}

/**
 * The form is open for one customer but another was named. Null when the name
 * fits, or none was said.
 */
export function otherClientNamed(proposal: VoiceProposal, customerId: number): { name: string; client: VoiceClient | null } | null {
  const said = proposal.client;
  if (said.status === "matched") return said.client.id === customerId ? null : { name: said.client.fullName, client: said.client };
  if (said.status === "choose") {
    if (said.candidates.some((candidate) => candidate.id === customerId)) return null;
    return { name: said.name || said.candidates[0].fullName, client: null };
  }
  return said.status === "notFound" ? { name: said.name, client: null } : null;
}

// ---------------------------------------------------------------- analysis

export interface DebtMetrics {
  totalDebt: number;
  advanceBalance: number;
  overdueAmount: number;
  debtorCount: number | null;
  overdueDebtorCount: number | null;
  paidLast30Days: number | null;
  issuedLast30Days: number | null;
  maxOverdueDays: number | null;
  avgDaysToRepay: number | null;
  /** 0..1 */
  onTimeRepaymentRate: number | null;
  lastPaymentDaysAgo: number | null;
  /** How many debts and payments the figures come from. */
  transactionCount: number | null;
}

export const AI_TONES = ["serious", "simple", "funny"] as const;
/** The same summary, said three ways. */
export type AiTone = (typeof AI_TONES)[number];

export interface ToneText {
  /** The point in one line; "" on an answer from before titles. */
  title: string;
  summary: string;
  /** Where the debt is heading, said under the chart. */
  forecast: string;
  /** What to do today. */
  action: string;
}

export interface AnalysisText {
  summary: string;
  recommendations: string[];
  disclaimer: string;
  /** Null when the server wrote the summary one way only. */
  tones: Record<AiTone, ToneText | null> | null;
  /** The server's own short text: the assistant did not answer. */
  template: boolean;
}

export interface AttentionClient {
  id: number;
  fullName: string;
  overdueAmount: number;
  maxOverdueDays: number | null;
  neverPaid: boolean;
  newDebtWhileOverdue: boolean;
}

/** This month so far against the same days of the last one. */
export interface DebtFlow {
  issued: number;
  issuedBefore: number;
  issuedChange: number | null;
  paid: number;
  paidBefore: number;
  paidChange: number | null;
  /** Above zero: the debt grew. */
  net: number;
}

/** What is owed on a day: the end of a past month, today, or a day ahead. */
export interface DebtPoint {
  /** "YYYY-MM-DD" */
  date: string;
  amount: number;
}

export type AnalysisLevel = "good" | "attention" | "danger";

/** One thing worth noticing, in the server's own words. */
export interface Finding {
  title: string;
  text: string;
  value: string;
  valueLabel: string;
  level: AnalysisLevel;
  /** Days, oldest first; drawn in place of the value. */
  bars: number[];
}

/** Where the debt has been, where it is going and what stands out. */
export interface AnalysisInsight {
  history: DebtPoint[];
  /** Null until there is enough history to look ahead. */
  forecast: {
    pace: DebtPoint[];
    paceText: string;
    /** Empty when there is no plan to draw. */
    plan: DebtPoint[];
    planText: string;
    planMonthlyPayment: number | null;
    planTopDebtors: number | null;
  } | null;
  /** What counts as late, day by day, if nobody pays. */
  overdueIfUnpaid: DebtPoint[];
  findings: Finding[];
}

/** What the server worked out itself, there before the assistant writes. */
export interface AnalysisOverview {
  level: AnalysisLevel | null;
  levelText: string;
  flow: DebtFlow | null;
  /** Counted late although no return day was agreed. */
  overdueWithoutDueDate: number;
  /** Owed with no return day agreed, late or not. */
  openWithoutDueDate: number;
  assumedTermDays: number | null;
  attentionClients: AttentionClient[];
  /** How this customer usually pays. */
  habit: string;
  signals: string[];
  /** Null on a server that does not send it yet. */
  insight: AnalysisInsight | null;
}

export interface AnalysisJob {
  /** Nothing was written since the last analysis: this is that one again. */
  cached: boolean;
  jobId: string;
  state: "running" | "done" | "failed";
  /** Accepted, but the assistant has not started on it yet. */
  queued: boolean;
  /** Why there are no words of the assistant's own. */
  problem: "ai.errors.busy" | "ai.errors.quota" | "ai.errors.planLimit" | null;
  pollAfterMs: number;
  metrics: DebtMetrics | null;
  overview: AnalysisOverview | null;
  result: AnalysisText | null;
  quota: AiQuota | null;
}

function readMetrics(value: unknown): DebtMetrics | null {
  if (!value || typeof value !== "object") return null;
  const raw = record(value);
  return {
    totalDebt: numberOrNull(raw.totalDebt) ?? 0,
    advanceBalance: numberOrNull(raw.advanceBalance) ?? 0,
    overdueAmount: numberOrNull(raw.overdueAmount) ?? 0,
    debtorCount: numberOrNull(raw.debtorCount),
    overdueDebtorCount: numberOrNull(raw.overdueDebtorCount),
    paidLast30Days: numberOrNull(raw.paidLast30Days),
    issuedLast30Days: numberOrNull(raw.issuedLast30Days),
    maxOverdueDays: numberOrNull(raw.maxOverdueDays),
    avgDaysToRepay: numberOrNull(raw.avgDaysToRepay),
    onTimeRepaymentRate: numberOrNull(raw.onTimeRepaymentRate),
    lastPaymentDaysAgo: numberOrNull(raw.lastPaymentDaysAgo),
    transactionCount: numberOrNull(raw.transactionCount),
  };
}

const texts = (value: unknown) => list(value).map(text).filter(Boolean);

function readFlow(value: unknown): DebtFlow | null {
  if (!value || typeof value !== "object") return null;
  const raw = record(value);
  const issued = numberOrNull(raw.issuedCurrent) ?? 0;
  const paid = numberOrNull(raw.paidCurrent) ?? 0;
  return {
    issued,
    issuedBefore: numberOrNull(raw.issuedPrevious) ?? 0,
    issuedChange: numberOrNull(raw.issuedChangePercent),
    paid,
    paidBefore: numberOrNull(raw.paidPrevious) ?? 0,
    paidChange: numberOrNull(raw.paidChangePercent),
    net: numberOrNull(raw.netCurrent) ?? issued - paid,
  };
}

function attentionClient(value: unknown): AttentionClient | null {
  const raw = record(value);
  const id = numberOrNull(raw.id);
  const fullName = text(raw.fullName);
  if (id === null || !fullName) return null;
  return {
    id,
    fullName,
    overdueAmount: numberOrNull(raw.overdueAmount) ?? 0,
    maxOverdueDays: numberOrNull(raw.maxOverdueDays),
    neverPaid: raw.neverPaid === true,
    newDebtWhileOverdue: raw.newDebtWhileOverdue === true,
  };
}

const levelOf = (value: unknown): AnalysisLevel | null => {
  const level = text(value).toLowerCase();
  return level === "good" || level === "attention" || level === "danger" ? level : null;
};

/** Oldest first; a point without a day or an amount is left out. */
function points(value: unknown, field: "debt" | "overdueAmount"): DebtPoint[] {
  return list(value)
    .flatMap((item) => {
      const raw = record(item);
      const date = text(raw.date).slice(0, 10);
      const amount = numberOrNull(raw[field]);
      return amount !== null && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [{ date, amount: Math.max(0, amount) }] : [];
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

function finding(value: unknown): Finding | null {
  const raw = record(value);
  const title = text(raw.title);
  if (!title) return null;
  return {
    title,
    text: text(raw.text),
    value: typeof raw.value === "number" ? String(raw.value) : text(raw.value),
    valueLabel: text(raw.valueLabel),
    level: levelOf(raw.level) ?? "attention",
    bars: list(raw.bars).map(numberOrNull).filter((bar): bar is number => bar !== null && bar >= 0),
  };
}

function readInsight(value: unknown): AnalysisInsight | null {
  if (!value || typeof value !== "object") return null;
  const raw = record(value);
  const ahead = record(raw.forecast);
  const history = points(raw.history, "debt");
  const pace = points(ahead.currentPace, "debt");
  return {
    history,
    forecast:
      raw.forecastReady === true && history.length && pace.length
        ? {
            pace,
            paceText: text(ahead.currentPaceText),
            plan: points(ahead.plan, "debt"),
            planText: text(ahead.planText),
            planMonthlyPayment: numberOrNull(ahead.planMonthlyPayment),
            planTopDebtors: numberOrNull(ahead.planTopDebtors),
          }
        : null,
    overdueIfUnpaid: points(raw.overdueIfUnpaid, "overdueAmount"),
    findings: list(raw.findings).map(finding).filter((item): item is Finding => item !== null),
  };
}

/** Null on a server that does not send it yet. */
function readOverview(value: unknown): AnalysisOverview | null {
  if (!value || typeof value !== "object") return null;
  const raw = record(value);
  return {
    level: levelOf(raw.level),
    levelText: text(raw.levelText),
    flow: readFlow(raw.comparison),
    overdueWithoutDueDate: numberOrNull(raw.overdueWithoutDueDateAmount) ?? 0,
    openWithoutDueDate: numberOrNull(raw.openWithoutDueDateAmount) ?? 0,
    assumedTermDays: numberOrNull(raw.assumedTermDays),
    attentionClients: list(raw.attentionClients).map(attentionClient).filter((item): item is AttentionClient => item !== null),
    habit: text(raw.habit) || text(record(raw.habit).text),
    signals: texts(list(raw.signals).map((signal) => record(signal).text)),
    insight: readInsight(raw.insight),
  };
}

export const OVERDUE_FILTERS = ["priority", "all", "never_paid"] as const;
export type OverdueFilter = (typeof OVERDUE_FILTERS)[number];

export interface OverdueClient extends AttentionClient {
  /** Why they are on the list, ready to show. */
  reason: string;
}

/** One page of the customers who are late, the ones to talk to first on top. */
export interface OverduePage {
  clients: OverdueClient[];
  page: number;
  pageSize: number;
  total: number;
  overdueAmount: number;
  counts: Record<OverdueFilter, number>;
  /** How much of the late money the first ones hold, 0–100. */
  prioritySharePercent: number | null;
}

export function readOverduePage(value: unknown): OverduePage {
  const raw = record(value);
  const count = (field: unknown) => Math.max(0, Math.trunc(numberOrNull(field) ?? 0));
  return {
    clients: list(raw.items).flatMap((item) => {
      const person = attentionClient(item);
      return person ? [{ ...person, reason: text(record(item).reasonText) }] : [];
    }),
    page: count(raw.page) || 1,
    pageSize: count(raw.pageSize) || 1,
    total: count(raw.total),
    overdueAmount: numberOrNull(raw.overdueAmount) ?? 0,
    counts: { priority: count(raw.priorityCount), all: count(raw.allCount), never_paid: count(raw.neverPaidCount) },
    prioritySharePercent: numberOrNull(raw.prioritySharePercent),
  };
}

function toneText(value: unknown): ToneText | null {
  const raw = record(value);
  const summary = text(raw.summary);
  return summary ? { title: text(raw.title), summary, forecast: text(raw.forecast), action: text(raw.action) } : null;
}

function readTones(value: unknown): AnalysisText["tones"] {
  const raw = record(value);
  const tones = { serious: toneText(raw.serious), simple: toneText(raw.simple), funny: toneText(raw.funny) };
  return tones.simple || tones.serious ? tones : null;
}

/** The chosen tone, or the plain one when the assistant did not write it. */
export function shownTone(tones: NonNullable<AnalysisText["tones"]>, chosen: AiTone): AiTone {
  if (tones[chosen]) return chosen;
  return tones.simple ? "simple" : "serious";
}

/** The shop's own allowance ran out. The server's own budget is not it: that is the assistant being down. */
function limitProblem(reason: string): NonNullable<AnalysisJob["problem"]> {
  if (reason.includes("plan_limit")) return "ai.errors.planLimit";
  return reason.includes("daily_limit") ? "ai.errors.quota" : "ai.errors.busy";
}

export function readAnalysisJob(value: unknown): AnalysisJob {
  const raw = record(value);
  const result = record(raw.result);
  const reason = `${text(result.fallbackReason)} ${text(raw.errorCode)}`.toLowerCase();
  // "Fallback" is the server's template, written because the assistant did not
  // answer: shown, but marked as such. When the shop's limit is the reason,
  // that is what has to be said.
  const template = (text(result.source) || text(raw.source)).toLowerCase() === "fallback";
  const tones = template ? null : readTones(result.tones);
  const limited = template && limitProblem(reason) !== "ai.errors.busy";
  const summary = limited ? "" : text(result.summary) || (tones?.simple ?? tones?.serious)?.summary || "";
  const status = text(raw.status).toLowerCase();
  const running = status === "queued" || status === "running";
  return {
    jobId: text(raw.jobId),
    state: status === "completed" && summary ? "done" : running ? "running" : "failed",
    queued: status === "queued",
    problem: summary || running ? null : limitProblem(reason),
    // The server's pace, within reason.
    pollAfterMs: Math.min(15_000, Math.max(1_500, numberOrNull(raw.pollAfterMs) ?? 2_500)),
    cached: raw.cached === true,
    metrics: readMetrics(raw.metrics),
    overview: readOverview(raw.overview),
    quota: readQuota(raw.quota),
    result: summary
      ? {
          summary,
          recommendations: texts(result.recommendations),
          disclaimer: text(result.disclaimer),
          tones,
          template,
        }
      : null,
  };
}

/**
 * The assistant writes amounts as "300000.00 UZS"; the app's way of writing
 * money replaces it, so the words read like the numbers above them.
 */
export function readableAmounts(line: string, currencyCode: string, format: (amount: number) => string): string {
  // A shop has one currency: "UZS: …" in front of a line says nothing.
  const said = line.replace(new RegExp(`^${currencyCode}\\s*:\\s*`), "");
  // Sums come as "161000 so'm" and "161 000 so'mlik" too.
  const unit = currencyCode === "UZS" ? "(?:UZS\\b|so['‘’ʻ`]m)" : `${currencyCode}\\b`;
  return said.replace(new RegExp(`(\\d{1,3}(?:[ \u00a0,.]\\d{3})+|\\d+)([.,]\\d{1,2})?\\s?${unit}`, "g"), (_match, whole: string, cents?: string) =>
    format(Number(whole.replace(/\D/g, "") + (cents ?? "").replace(",", "."))),
  );
}

/** The first sentence, which carries the point, and what explains it. */
export function splitLead(words: string): [lead: string, rest: string] {
  const end = words.match(/[.!?]\s+(?=\p{Lu})|(?<=\p{L}{4})[.!?]\s+(?=\d)/u);
  if (!end || end.index === undefined) return [words, ""];
  return [words.slice(0, end.index + 1), words.slice(end.index + end[0].length)];
}

// ------------------------------------------------------------------ errors

function failure(error: unknown): { status: number | null; code: string } {
  const response = record(record(error).response);
  const data = record(response.data);
  return { status: numberOrNull(response.status), code: text(data.code) || text(record(data.extensions).code) };
}

/**
 * What a failed request says about the assistant on this server: false when it
 * is switched off (or the server is older than it), true when it answered as
 * the assistant, null when nothing can be told (no connection, no access).
 */
export function availabilityFrom(error: unknown): boolean | null {
  const { status, code } = failure(error);
  if (code === "ai_not_configured" || code === "ai_disabled") return false;
  if (status === 404) return code !== "";
  if (status === 401 || status === 403 || status === null) return null;
  return code ? true : null;
}

export type AiErrorKey =
  | "ai.errors.busy"
  | "ai.errors.quota"
  | "ai.errors.planLimit"
  | "ai.errors.network"
  | "ai.errors.offline"
  | "ai.errors.serverDown"
  | "ai.errors.failed"
  | "ai.errors.tooShort"
  | "ai.errors.tooLong"
  | "ai.errors.micFailed"
  | "ai.errors.unavailable"
  | "ai.errors.screenUnavailable"
  | "ai.analysis.noData";

const ERROR_KEYS: Record<string, AiErrorKey> = {
  ai_not_configured: "ai.errors.unavailable",
  ai_disabled: "ai.errors.unavailable",
  ai_unavailable: "ai.errors.busy",
  ai_timeout: "ai.errors.busy",
  ai_busy: "ai.errors.busy",
  ai_daily_limit_exceeded: "ai.errors.quota",
  ai_plan_limit_exceeded: "ai.errors.planLimit",
  audio_required: "ai.errors.tooShort",
  text_required: "ai.errors.tooShort",
  audio_too_large: "ai.errors.tooLong",
  audio_too_long: "ai.errors.tooLong",
  audio_format_unsupported: "ai.errors.micFailed",
  audio_decode_failed: "ai.errors.micFailed",
  no_data: "ai.analysis.noData",
};

export function aiErrorKey(error: unknown): AiErrorKey {
  const { status, code } = failure(error);
  if (ERROR_KEYS[code]) return ERROR_KEYS[code];
  // The phone gave up waiting: the assistant is slow, the internet is fine.
  if (status === null) return record(error).code === "ECONNABORTED" ? "ai.errors.busy" : "ai.errors.network";
  if (status === 403) return "ai.errors.screenUnavailable";
  if (status === 404) return "ai.errors.unavailable";
  return status >= 500 ? "ai.errors.busy" : "ai.errors.failed";
}

/**
 * Why the assistant cannot be reached, said as it is: no internet on the phone,
 * or the server down with the internet fine. An answer of its own (a limit, no
 * data) stays what it is.
 */
export function withConnection(key: AiErrorKey, problem: "noInternet" | "serverDown" | null): AiErrorKey {
  if (!problem || (key !== "ai.errors.network" && key !== "ai.errors.busy")) return key;
  return problem === "noInternet" ? "ai.errors.offline" : "ai.errors.serverDown";
}

/** The answer never came, or the server was not there to give one. */
export const isUnreachable = (key: string | null) =>
  key === "ai.errors.offline" || key === "ai.errors.serverDown" || key === "ai.errors.network";

/** The assistant writes Uzbek and Russian; other app languages get Russian. */
export function aiLanguage(locale: string): "uz" | "ru" {
  return locale === "uz" ? "uz" : "ru";
}

/** The assistant's own requests: one being slow or off is not the server being down. */
export function isAiRoute(url: string | undefined): boolean {
  return /\/(voice-parse|text-parse|ai-analysis|ai\/quota)(\/|\?|$)/.test(url ?? "");
}
