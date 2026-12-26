import type {
  BulkSmsResponse,
  PagedResult,
  SmsHistoryItem,
  SmsRecipientLastStatus,
  SmsRecipientsPage,
  SmsSendResult,
  SmsSendQuota,
  SmsTemplate,
  SmsTemplateValues,
  SmsPreview,
  SmsQueue,
  AutoReminderSettings,
} from "../types";

type RecordValue = Record<string, unknown>;
const record = (value: unknown): RecordValue =>
  value && typeof value === "object" ? (value as RecordValue) : {};
const text = (...values: unknown[]) => {
  const value = values.find((item) => typeof item === "string");
  return typeof value === "string" ? value.trim() : "";
};
const number = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};
const positiveId = (value: unknown) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
};

function parseSendQuota(input: unknown): SmsSendQuota | undefined {
  const value = record(input);
  if (!Object.keys(value).length) return undefined;
  const nullable = (candidate: unknown) =>
    candidate === null || candidate === undefined ? null : number(candidate);
  return {
    periodMonth: text(value.periodMonth) || null,
    periodEnd: text(value.periodEnd) || null,
    monthlyLimit: nullable(value.monthlyLimit),
    monthlyUsed: Math.max(0, number(value.monthlyUsed)),
    monthlyRemaining: nullable(value.monthlyRemaining),
    purchasedRemaining: Math.max(0, number(value.purchasedRemaining)),
    totalRemaining: nullable(value.totalRemaining),
  };
}

export function parseSmsTemplate(input: unknown): SmsTemplate {
  const outer = record(input);
  const value = Object.keys(record(outer.data)).length
    ? record(outer.data)
    : Object.keys(record(outer.result)).length
      ? record(outer.result)
      : outer;
  const template = text(value.template);
  if (!template) throw new Error("SMS shabloni noto'g'ri formatda qaytdi");

  const placeholders = Array.isArray(value.placeholders)
    ? value.placeholders.filter(
        (placeholder): placeholder is string =>
          typeof placeholder === "string" && placeholder.trim().length > 0,
      )
    : [];

  return {
    template,
    placeholders: [...new Set(placeholders.map((item) => item.trim()))],
  };
}

export function renderSmsTemplate(
  template: string,
  values: SmsTemplateValues,
): string {
  return template.replace(
    /\{([a-zA-Z][a-zA-Z0-9_]*)\}/g,
    (placeholder, key) => {
      const value = values[key];
      return value === undefined ? placeholder : value;
    },
  );
}

function extractPage(input: unknown): { count: number; items: unknown[] } {
  if (Array.isArray(input)) return { count: input.length, items: input };
  const outer = record(input);
  for (const key of ["results", "items", "data", "result"]) {
    const candidate = outer[key];
    if (Array.isArray(candidate)) {
      return {
        count: Math.max(0, Math.trunc(number(outer.count, candidate.length))),
        items: candidate,
      };
    }
    const nested = record(candidate);
    for (const nestedKey of ["results", "items", "data"]) {
      if (Array.isArray(nested[nestedKey])) {
        const items = nested[nestedKey] as unknown[];
        return {
          count: Math.max(
            0,
            Math.trunc(number(nested.count ?? outer.count, items.length)),
          ),
          items,
        };
      }
    }
  }
  throw new Error("SMS ro'yxati noto'g'ri formatda qaytdi");
}


const RECIPIENT_LAST_STATUSES = new Set<SmsRecipientLastStatus>([
  "sent", "queued", "pending", "failed", "cancelled",
]);
function parseRecipientLastStatus(value: unknown): SmsRecipientLastStatus | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return RECIPIENT_LAST_STATUSES.has(normalized as SmsRecipientLastStatus)
    ? (normalized as SmsRecipientLastStatus) : null;
}

export function parseSmsRecipients(input: unknown): SmsRecipientsPage {
  const page = extractPage(input);
  return {
    count: page.count,
    knowsOverdue: page.items.length ? page.items.some((value) => "overdueAmount" in record(value)) : null,
    results: page.items.flatMap((value) => {
      const item = record(value);
      const id = positiveId(item.id ?? item.clientId);
      if (!id) return [];
      return [
        {
          id,
          fullName: text(item.fullName, item.clientName),
          phone: text(item.phoneNumber, item.phone),
          currentBalance: number(item.currentBalance),
          overdueBalance: number(item.overdueBalance),
          overdueAmount: Math.max(0, number(item.overdueAmount)),
          overdueDays: Math.max(0, Math.trunc(number(item.overdueDays))),
          isBlacklisted: item.isBlacklisted === true,
          blacklistedOrganizationCount: Math.max(
            0,
            Math.trunc(number(item.blacklistedOrganizationCount)),
          ),
          canSend: item.canSend === true,
          nextSmsAvailableDate: text(item.nextSmsAvailableDate) || undefined,
          lastSmsAt: text(item.lastSmsAt) || undefined,
          lastSmsStatus: parseRecipientLastStatus(item.lastSmsStatus),
          smsSentToday:
            item.smsSentToday === true ||
            item.isSmsSentToday === true ||
            item.sentToday === true,
          cannotSendReason:
            text(item.cannotSendReason, item.skipReason, item.reason) ||
            undefined,
        },
      ];
    }),
  };
}

export function parseSmsSendResult(value: unknown): SmsSendResult {
  const outer = record(value);
  const item = Object.keys(record(outer.data)).length
    ? record(outer.data)
    : Object.keys(record(outer.result)).length
      ? record(outer.result)
      : outer;
  return {
    logId: positiveId(item.logId),
    clientId: positiveId(item.clientId ?? item.id),
    fullName: text(item.fullName, item.clientName) || undefined,
    phone: text(item.phoneNumber, item.phone) || undefined,
    status: text(item.status) || "unknown",
    queuePosition: positiveId(item.queuePosition),
    estimatedSendDate: text(item.estimatedSendDate) || undefined,
    message: text(item.message) || undefined,
    errorMessage: text(item.errorMessage, item.error) || undefined,
    quotaSource: text(item.quotaSource) || undefined,
    quota: parseSendQuota(item.quota),
  };
}

export function parseBulkSmsResponse(input: unknown): BulkSmsResponse {
  const outer = record(input);
  const value = Object.keys(record(outer.data)).length
    ? record(outer.data)
    : Object.keys(record(outer.result)).length
      ? record(outer.result)
      : outer;
  const rawResults = Array.isArray(value.results) ? value.results : [];
  return {
    sentCount: Math.max(0, Math.trunc(number(value.sentCount))),
    queuedCount: Math.max(0, Math.trunc(number(value.queuedCount, rawResults.filter((item) => text(record(item).status).toLowerCase() === "queued").length))),
    failedCount: Math.max(0, Math.trunc(number(value.failedCount))),
    skippedCount: Math.max(0, Math.trunc(number(value.skippedCount))),
    results: rawResults.map(parseSmsSendResult),
    quotaSource: text(value.quotaSource) || undefined,
    quota: parseSendQuota(value.quota),
  };
}

export function parseSmsHistory(input: unknown): PagedResult<SmsHistoryItem> {
  const page = extractPage(input);
  return {
    count: page.count,
    results: page.items.map((value, index) => {
      const item = record(value);
      const status = text(item.status) || "unknown";
      return {
        id: positiveId(item.id ?? item.logId) ?? -(index + 1),
        clientId: positiveId(item.clientId),
        fullName: text(item.clientFullName, item.fullName, item.clientName),
        phone: text(item.phoneNumber, item.phone),
        status,
        normalizedStatus: status.toLocaleLowerCase(),
        source: text(item.source) || undefined,
        queuePosition: positiveId(item.queuePosition ?? item.position),
        estimatedSendDate: text(item.estimatedSendDate) || undefined,
        sentAt:
          text(item.sentDate, item.sentAt, item.createdDate, item.date) ||
          undefined,
        message: text(item.message, item.smsText) || undefined,
        errorMessage: text(item.errorMessage, item.error) || undefined,
      };
    }),
  };
}

export function parseSmsPreview(input: unknown): SmsPreview {
  const outer = record(input);
  const data = Object.keys(record(outer.data)).length ? record(outer.data) :
    Object.keys(record(outer.result)).length ? record(outer.result) : outer;
  const message = text(data.message);
  if (!message) throw new Error("SMS preview javobi noto'g'ri formatda");
  const count = (v: unknown) =>
    typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0;
  const skippedClients = Array.isArray(data.skippedClients)
    ? data.skippedClients.flatMap((value: unknown) => {
        const row = record(value);
        const clientId = positiveId(row.clientId);
        return clientId ? [{ clientId, fullName: text(row.fullName), reason: text(row.reason) }] : [];
      })
    : [];
  return {
    requested: count(data.requested), eligible: count(data.eligible),
    sendNow: count(data.sendNow), queued: count(data.queued),
    skipped: count(data.skipped),
    estimatedLastSendDate: text(data.estimatedLastSendDate) || null,
    quotaRemaining: data.quotaRemaining == null ? null : number(data.quotaRemaining),
    ownDevice: data.ownDevice === true, message, skippedClients,
  };
}

// Only the queue envelope is confirmed. Items reuse known history fields;
 // cancellation must be hidden if an item has no valid positive log ID.
export function parseSmsQueue(input: unknown): SmsQueue {
  const outer = record(input);
  const data = Object.keys(record(outer.data)).length ? record(outer.data) : outer;
  if (!Array.isArray(data.items) ||
      typeof data.queuedCount !== "number" || !Number.isSafeInteger(data.queuedCount) || data.queuedCount < 0 ||
      typeof data.ownDevice !== "boolean") {
    throw new Error("SMS navbati javobi noto'g'ri formatda");
  }
  return {
    queuedCount: data.queuedCount,
    ownDevice: data.ownDevice,
    items: (data.items as unknown[]).map((value, index) => {
      const item = record(value);
      return {
        id: positiveId(item.logId) ?? -(index + 1),
        clientId: positiveId(item.clientId),
        fullName: text(item.clientName, item.clientFullName),
        phone: text(item.phoneNumber),
        status: "queued",
        normalizedStatus: "queued",
        source: text(item.source) || undefined,
        queuePosition: positiveId(item.position),
        estimatedSendDate: text(item.estimatedSendDate) || undefined,
        sentAt: text(item.createdDate) || undefined,
      };
    }),
  };
}

export function parseAutoReminderSettings(input: unknown): AutoReminderSettings {
  const outer = record(input);
  const data = Object.keys(record(outer.data)).length ? record(outer.data) : outer;
  const { available, enabled, intervalDays, minBalance, minIntervalDays, lastRunDate, paidOffEnabled } = data;
  if (typeof available !== "boolean" || typeof enabled !== "boolean" ||
      typeof intervalDays !== "number" || !Number.isSafeInteger(intervalDays) || intervalDays < 1 ||
      typeof minIntervalDays !== "number" || !Number.isSafeInteger(minIntervalDays) || minIntervalDays < 1 ||
      typeof minBalance !== "number" || !Number.isFinite(minBalance) || minBalance < 0 ||
      (lastRunDate != null && typeof lastRunDate !== "string")) {
    throw new Error("Avto eslatma javobi noto'g'ri formatda");
  }
  return {
    available, enabled, intervalDays, minBalance, minIntervalDays, lastRunDate: lastRunDate ?? null,
    ...(typeof paidOffEnabled === "boolean" ? { paidOffEnabled } : {}),
  };
}
