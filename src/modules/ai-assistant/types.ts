import type { Customer } from "../clients/types";
import type { Transaction, TransactionType } from "../transactions/types";
import type { DueClient } from "../debt-due/utils/dueClients";
import type { ReportsResponse } from "../reports/types";
import type { Locale } from "../../i18n/types";
import type { CustomerResolution } from "./utils/customerMatch";

/** What the assistant may read. The screens' own queries and caches behind it. */
export interface AssistantData {
  customers(): readonly Customer[];
  customerHistory(customerId: number): Promise<Transaction[]>;
  dueClients(date: string): Promise<DueClient[]>;
  reports(): Promise<ReportsResponse | null>;
}

export interface AssistantContext {
  locale: Locale;
  /** "YYYY-MM-DD", the phone's day. */
  today: string;
  currencyLabel: string;
  formatMoney(amount: number): string;
  /** "Faqat ko'rish": the shop can be looked at, not written to. */
  readOnly: boolean;
  canOpenSms: boolean;
}

export type AssistantScreen =
  | "customers"
  | "reports"
  | "sms"
  | "settings"
  | "due_today"
  | "history"
  | "notifications"
  | "subscription"
  | "customer";

export interface TodayActivity {
  debtCount: number;
  debtSum: number;
  paymentCount: number;
  paymentSum: number;
  items: { customerId: number; name: string; type: TransactionType; amount: number; note?: string }[];
  /** Only some customers' histories were read: the shop has too many. */
  partial: boolean;
}

export type AssistantCard =
  | {
      type: "summary";
      totalDebt: number;
      debtors: number;
      customers: number;
      dueToday: number | null;
      overdue: number;
    }
  | { type: "customer"; customer: Customer; history: Transaction[] }
  | {
      type: "list";
      kind: "due_today" | "overdue" | "top_debtors";
      total: number;
      items: { customerId: number; name: string; amount: number; detail?: string }[];
    }
  | { type: "today"; activity: TodayActivity };

export interface TransactionProposal {
  type: TransactionType;
  amount: number;
  note: string;
  dueDate: string | null;
  /** The name as it was said: a new customer is created under it. */
  spokenName: string;
  resolution: CustomerResolution<Customer>;
}

export type AssistantReply = { transcript?: string; text: string } & (
  | { kind: "answer"; card?: AssistantCard }
  | { kind: "proposal"; proposal: TransactionProposal }
  | { kind: "navigate"; screen: AssistantScreen; customerId?: number }
  | { kind: "language"; locale: Locale }
  | { kind: "sms"; customer: Customer }
);

export type AssistantInput = { text: string } | { audioWavBase64: string };
