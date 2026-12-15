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
  | "amountSmall";

export interface VoiceClient {
  id: number;
  fullName: string;
  currentBalance: number;
}

export interface VoiceProposal {
  transcript: string;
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
};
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

function client(value: unknown): VoiceClient | null {
  const raw = record(value);
  const id = numberOrNull(raw.id);
  const fullName = text(raw.fullName);
  return id === null || !fullName ? null : { id, fullName, currentBalance: numberOrNull(raw.currentBalance) ?? 0 };
}

export function readVoiceProposal(value: unknown, today: string): VoiceProposal {
  const raw = record(value);
  const codes = list(raw.warnings).map(String);
  const type = raw.formType === "debt" || raw.formType === "payment" ? raw.formType : null;
  const amount = numberOrNull(raw.amount);
  const due = text(raw.dueDate).slice(0, 10);
  const said = record(raw.client);
  const name = text(said.suggestedName);
  const matched = client(said.matched);
  const candidates = list(said.candidates).map(client).filter((item): item is VoiceClient => item !== null);
  return {
    transcript: text(raw.transcript),
    type,
    // Never converted: an amount in another currency is typed by the user.
    amount: amount !== null && amount > 0 && !codes.includes("currency_mismatch") ? amount : null,
    note: text(raw.description).slice(0, 250),
    dueDate: type !== "payment" && /^\d{4}-\d{2}-\d{2}$/.test(due) && due >= today ? due : null,
    client:
      said.status === "matched" && matched
        ? { status: "matched", client: matched }
        : candidates.length
          ? { status: "choose", candidates, name }
          : name
            ? { status: "notFound", name }
            : { status: "noName" },
    warnings: [...new Set(codes.map((code) => WARNINGS[code]).filter(Boolean))],
  };
}

/** Nothing in it to fill a form with. */
export function isEmptyProposal(proposal: VoiceProposal): boolean {
  return proposal.amount === null && proposal.client.status === "noName" && !proposal.note && !proposal.dueDate && !proposal.warnings.includes("currency");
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
  /** 1–7, 8–30, 31–60, 61–90, 90+ days overdue. */
  aging: number[];
}

export interface AnalysisText {
  summary: string;
  highlights: string[];
  risks: string[];
  recommendations: string[];
  disclaimer: string;
}

export interface AnalysisJob {
  jobId: string;
  state: "running" | "done" | "failed";
  pollAfterMs: number;
  metrics: DebtMetrics | null;
  result: AnalysisText | null;
}

function readMetrics(value: unknown): DebtMetrics | null {
  if (!value || typeof value !== "object") return null;
  const raw = record(value);
  const aging = record(raw.aging);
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
    aging: ["d1To7", "d8To30", "d31To60", "d61To90", "d90Plus"].map((key) => numberOrNull(aging[key]) ?? 0),
  };
}

const texts = (value: unknown) => list(value).map(text).filter(Boolean);

export function readAnalysisJob(value: unknown): AnalysisJob {
  const raw = record(value);
  const result = record(raw.result);
  const summary = text(result.summary);
  const status = text(raw.status).toLowerCase();
  return {
    jobId: text(raw.jobId),
    state: status === "completed" && summary ? "done" : status === "queued" || status === "running" ? "running" : "failed",
    // The server's pace, within reason.
    pollAfterMs: Math.min(15_000, Math.max(1_500, numberOrNull(raw.pollAfterMs) ?? 2_500)),
    metrics: readMetrics(raw.metrics),
    result: summary
      ? {
          summary,
          highlights: texts(result.highlights),
          risks: texts(result.risks),
          recommendations: texts(result.recommendations),
          disclaimer: text(result.disclaimer),
        }
      : null,
  };
}

/**
 * The assistant writes amounts as "300000.00 UZS"; the app's way of writing
 * money replaces it, so the words read like the numbers above them.
 */
export function readableAmounts(line: string, currencyCode: string, format: (amount: number) => string): string {
  return line.replace(new RegExp(`(\\d{1,3}(?:[ \u00a0]\\d{3})+|\\d+)([.,]\\d{1,2})?\\s?${currencyCode}\\b`, "g"), (_match, whole: string, cents?: string) =>
    format(Number(whole.replace(/\D/g, "") + (cents ?? "").replace(",", "."))),
  );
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
  | "ai.errors.network"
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

/** The assistant writes Uzbek and Russian; other app languages get Russian. */
export function aiLanguage(locale: string): "uz" | "ru" {
  return locale === "uz" ? "uz" : "ru";
}

/** The assistant's own requests: one being slow or off is not the server being down. */
export function isAiRoute(url: string | undefined): boolean {
  return /\/(voice-parse|text-parse|ai-analysis)(\/|\?|$)/.test(url ?? "");
}
