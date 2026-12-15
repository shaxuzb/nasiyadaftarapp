import type { Customer } from "../../clients/types";
import type { Locale } from "../../../i18n/types";
import type { GeminiFunctionDeclaration, GeminiSchema } from "./gemini";
import type {
  AssistantCard,
  AssistantContext,
  AssistantData,
  AssistantReply,
  AssistantScreen,
  TodayActivity,
} from "../types";
import { findCustomers, resolveCustomer } from "../utils/customerMatch";

// What the model may do, and the code that does it. The model never writes
// anything itself: a write comes back as a proposal the user confirms.

const LOCALES: Locale[] = ["uz", "ru", "en", "kk", "tg", "ky", "tr", "tk"];
const SCREENS: AssistantScreen[] = [
  "customers",
  "reports",
  "sms",
  "settings",
  "due_today",
  "history",
  "notifications",
  "subscription",
  "customer",
];
const SHOW = ["none", "summary", "customer", "due_today", "overdue", "top_debtors", "today"] as const;
type Show = (typeof SHOW)[number];

const transcript: GeminiSchema = {
  type: "STRING",
  description:
    "What the user said, written out word for word in the language and script they used. Required for voice messages; for typed messages repeat their text.",
};
const customerId: GeminiSchema = {
  type: "INTEGER",
  description: "The customer's id from find_customers or an earlier answer. Never guess one.",
};

/** Tools that read: the model calls them, reads the answer, and goes on. */
export const DATA_TOOLS: GeminiFunctionDeclaration[] = [
  {
    name: "find_customers",
    description:
      "Search the shop's customers by name (any spelling, Latin or Cyrillic) or by phone digits. Returns up to 5 matches with id, name and balance.",
    parameters: {
      type: "OBJECT",
      properties: { query: { type: "STRING", description: "A name or phone digits, as said." } },
      required: ["query"],
    },
  },
  {
    name: "get_customer",
    description:
      "One customer's details: balance (positive = they owe the shop), phone, and their last transactions with notes and due dates.",
    parameters: { type: "OBJECT", properties: { customer_id: customerId }, required: ["customer_id"] },
  },
  {
    name: "get_shop_summary",
    description:
      "The shop's totals: how much all customers owe, how many owe, how many customers, how many must pay today and how many are overdue, plus this month's debts and payments.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_due_customers",
    description: "Customers who were to pay back on a given day, with the amount due.",
    parameters: {
      type: "OBJECT",
      properties: { date: { type: "STRING", description: "YYYY-MM-DD; today when omitted." } },
    },
  },
  {
    name: "get_overdue_customers",
    description: "Customers whose payback date has passed and who still owe, largest first.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "get_top_debtors",
    description: "The customers who owe the most, largest first.",
    parameters: {
      type: "OBJECT",
      properties: { limit: { type: "INTEGER", description: "How many, 1-10. Default 5." } },
    },
  },
  {
    name: "get_today_activity",
    description: "Debts and payments written today: counts, sums and the list.",
    parameters: { type: "OBJECT", properties: {} },
  },
];

/** Tools that end the turn: what the user sees. */
export const ACTION_TOOLS: GeminiFunctionDeclaration[] = [
  {
    name: "respond",
    description:
      "Answer the user. Use after reading data, for questions, for small talk, and to ask for what is missing. Keep it to one or two short sentences.",
    parameters: {
      type: "OBJECT",
      properties: {
        transcript,
        text: { type: "STRING", description: "The answer, plain text, no markdown." },
        show: {
          type: "STRING",
          enum: [...SHOW],
          description:
            "A card to show under the answer with the data it is about: summary, customer (give customer_id), due_today, overdue, top_debtors, today; or none.",
        },
        customer_id: customerId,
      },
      required: ["transcript", "text"],
    },
  },
  {
    name: "propose_transaction",
    description:
      "Prepare a debt (the customer took goods or money on credit) or a payment (the customer paid back) for the user to confirm. Nothing is saved until they press Save. A customer who is not in the list is created on save.",
    parameters: {
      type: "OBJECT",
      properties: {
        transcript,
        customer_name: { type: "STRING", description: "The customer's name as said, with 'aka'/'opa' if said." },
        customer_id: customerId,
        type: { type: "STRING", enum: ["debt", "payment"] },
        amount: { type: "NUMBER", description: "In the shop's currency: '150 ming' = 150000, 'bir yarim million' = 1500000." },
        note: { type: "STRING", description: "What was taken or why, in a few words ('2 qop un'). Empty if nothing was said." },
        due_date: { type: "STRING", description: "A debt's payback day, YYYY-MM-DD, if one was said." },
        text: { type: "STRING", description: "One short sentence saying what you prepared." },
      },
      required: ["transcript", "customer_name", "type", "amount", "text"],
    },
  },
  {
    name: "open_screen",
    description: "Open a screen of the app for the user.",
    parameters: {
      type: "OBJECT",
      properties: {
        transcript,
        screen: { type: "STRING", enum: SCREENS, description: "'customer' opens one customer's page: give customer_id." },
        customer_id: customerId,
        text: { type: "STRING", description: "One short sentence." },
      },
      required: ["transcript", "screen", "text"],
    },
  },
  {
    name: "change_language",
    description: "Switch the app's language.",
    parameters: {
      type: "OBJECT",
      properties: {
        transcript,
        locale: { type: "STRING", enum: LOCALES },
        text: { type: "STRING", description: "One short sentence, in the NEW language." },
      },
      required: ["transcript", "locale", "text"],
    },
  },
  {
    name: "send_sms_reminder",
    description:
      "Open the SMS page with this customer ticked, to send them the shop's debt reminder. The user sends it there.",
    parameters: {
      type: "OBJECT",
      properties: {
        transcript,
        customer_name: { type: "STRING" },
        customer_id: customerId,
        text: { type: "STRING", description: "One short sentence." },
      },
      required: ["transcript", "customer_name", "text"],
    },
  },
];

export const ACTION_TOOL_NAMES = new Set(ACTION_TOOLS.map((tool) => tool.name));

export function buildSystemInstruction(context: AssistantContext): string {
  return [
    "You are the voice and chat assistant inside Qarz Daftar, a debt book app for small shops in Central Asia.",
    `Today is ${context.today}. The shop's currency is ${context.currencyLabel}. The app's language is "${context.locale}".`,
    "Answer in the language the user speaks or writes; when unsure, in the app's language. Uzbek may be in Latin or Cyrillic: answer in Latin Uzbek.",
    "Always answer by calling exactly one of: respond, propose_transaction, open_screen, change_language, send_sms_reminder. Call the data tools first when you need facts. Never invent numbers or customers.",
    "Amounts are plain numbers in the shop's currency. '150 ming' / '150 тысяч' / '150k' = 150000; 'bir yarim million' = 1500000; '1.2 mln' = 1200000.",
    "'qarz yoz', 'nasiyaga berdim', 'oldi', 'qarzga' mean a debt. 'to'ladi', 'qaytardi', 'pul berdi', 'uzdi' mean a payment.",
    "Turn spoken dates into YYYY-MM-DD from today: 'ertaga', 'indinga', '25-dekabrda', 'bir haftadan keyin', 'oy oxirida'.",
    "For a debt or payment call propose_transaction straight away with the name as said; the app finds the customer. If the amount or the customer is missing, ask with respond.",
    context.readOnly
      ? "This shop is view-only for the user: do not propose debts or payments; explain with respond that they can only look."
      : "",
    context.canOpenSms ? "" : "SMS is not available to this user: do not use send_sms_reminder.",
    "Balances: positive means the customer owes the shop; negative means they paid in advance.",
    "Keep answers to one or two short sentences, friendly and plain, no markdown, no lists. Say money with the currency.",
  ]
    .filter(Boolean)
    .join("\n");
}

function balanceOf(customer: Customer): number {
  return customer.currentBalance ?? 0;
}

function briefCustomer(customer: Customer) {
  return { id: customer.id, name: customer.fullName, balance: balanceOf(customer) };
}

/** Per-turn memory of what was read, to draw the cards from. */
export interface ToolMemory {
  summary?: Extract<AssistantCard, { type: "summary" }>;
  lists: Partial<Record<"due_today" | "overdue" | "top_debtors", Extract<AssistantCard, { type: "list" }>>>;
  today?: TodayActivity;
  customers: Map<number, Extract<AssistantCard, { type: "customer" }>>;
}

export function createToolMemory(): ToolMemory {
  return { lists: {}, customers: new Map() };
}

const TODAY_SCAN_LIMIT = 150;

async function mapLimited<T, R>(items: readonly T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = [];
  for (let index = 0; index < items.length; index += limit) {
    results.push(...(await Promise.all(items.slice(index, index + limit).map(run))));
  }
  return results;
}

async function todayActivity(data: AssistantData, today: string): Promise<TodayActivity> {
  const customers = data.customers().filter((customer) => customer.id > 0);
  const scanned = customers.slice(0, TODAY_SCAN_LIMIT);
  const activity: TodayActivity = {
    debtCount: 0,
    debtSum: 0,
    paymentCount: 0,
    paymentSum: 0,
    items: [],
    partial: customers.length > scanned.length,
  };
  await mapLimited(scanned, 6, async (customer) => {
    const history = await data.customerHistory(customer.id).catch(() => []);
    for (const item of history) {
      if (item.date.slice(0, 10) !== today) continue;
      if (item.type === "debt") {
        activity.debtCount++;
        activity.debtSum += item.amount;
      } else {
        activity.paymentCount++;
        activity.paymentSum += item.amount;
      }
      activity.items.push({
        customerId: customer.id,
        name: customer.fullName,
        type: item.type,
        amount: item.amount,
        note: item.note,
      });
    }
  });
  activity.items.sort((a, b) => b.amount - a.amount);
  return activity;
}

function overdueList(data: AssistantData) {
  const items = data
    .customers()
    .filter((customer) => (customer.overdueBalance ?? 0) > 0)
    .sort((a, b) => (b.overdueBalance ?? 0) - (a.overdueBalance ?? 0));
  return items;
}

/** Runs a data tool. The result goes back to the model; cards are kept for later. */
export async function runDataTool(
  name: string,
  args: Record<string, unknown>,
  data: AssistantData,
  context: AssistantContext,
  memory: ToolMemory,
): Promise<Record<string, unknown>> {
  switch (name) {
    case "find_customers": {
      const query = String(args.query ?? "");
      const matches = findCustomers(query, data.customers());
      return { matches: matches.map((match) => briefCustomer(match.customer)) };
    }
    case "get_customer": {
      const id = Number(args.customer_id);
      const customer = data.customers().find((item) => item.id === id);
      if (!customer) return { error: "No customer with that id. Use find_customers." };
      const history = await data.customerHistory(id).catch(() => []);
      const recent = [...history].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id).slice(0, 5);
      memory.customers.set(id, { type: "customer", customer, history: recent });
      return {
        ...briefCustomer(customer),
        phone: customer.phone,
        overdue: customer.overdueBalance ?? 0,
        recent: recent.map((item) => ({
          date: item.date.slice(0, 10),
          type: item.type,
          amount: item.amount,
          note: item.note ?? "",
          due_date: item.dueDate ?? null,
        })),
      };
    }
    case "get_shop_summary": {
      const customers = data.customers();
      const debtors = customers.filter((customer) => balanceOf(customer) > 0);
      const totalDebt = debtors.reduce((sum, customer) => sum + balanceOf(customer), 0);
      const [due, reports] = await Promise.all([
        data.dueClients(context.today).catch(() => null),
        data.reports().catch(() => null),
      ]);
      const overdue = overdueList(data).length;
      memory.summary = {
        type: "summary",
        totalDebt,
        debtors: debtors.length,
        customers: customers.length,
        dueToday: due ? due.length : null,
        overdue,
      };
      return {
        total_owed_to_shop: totalDebt,
        customers_who_owe: debtors.length,
        customers: customers.length,
        due_today: due ? due.length : "unknown",
        overdue_customers: overdue,
        this_month_debts: reports?.currentMonthDebt ?? "unknown",
        this_month_payments: reports?.currentMonthPayment ?? "unknown",
      };
    }
    case "get_due_customers": {
      const date = typeof args.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.date) ? args.date : context.today;
      const due = await data.dueClients(date);
      const total = due.reduce((sum, item) => sum + item.dueAmount, 0);
      if (date === context.today) {
        memory.lists.due_today = {
          type: "list",
          kind: "due_today",
          total,
          items: due.map((item) => ({ customerId: item.clientId, name: item.fullName, amount: item.dueAmount })),
        };
      }
      return {
        date,
        count: due.length,
        total_due: total,
        customers: due.slice(0, 15).map((item) => ({ id: item.clientId, name: item.fullName, due: item.dueAmount, balance: item.currentBalance })),
      };
    }
    case "get_overdue_customers": {
      const overdue = overdueList(data);
      const total = overdue.reduce((sum, customer) => sum + (customer.overdueBalance ?? 0), 0);
      memory.lists.overdue = {
        type: "list",
        kind: "overdue",
        total,
        items: overdue.map((customer) => ({ customerId: customer.id, name: customer.fullName, amount: customer.overdueBalance ?? 0 })),
      };
      return {
        count: overdue.length,
        total_overdue: total,
        customers: overdue.slice(0, 15).map((customer) => ({ ...briefCustomer(customer), overdue: customer.overdueBalance })),
      };
    }
    case "get_top_debtors": {
      const limit = Math.max(1, Math.min(10, Number(args.limit) || 5));
      const top = data
        .customers()
        .filter((customer) => balanceOf(customer) > 0)
        .sort((a, b) => balanceOf(b) - balanceOf(a));
      memory.lists.top_debtors = {
        type: "list",
        kind: "top_debtors",
        total: top.reduce((sum, customer) => sum + balanceOf(customer), 0),
        items: top.slice(0, 10).map((customer) => ({ customerId: customer.id, name: customer.fullName, amount: balanceOf(customer) })),
      };
      return { customers: top.slice(0, limit).map(briefCustomer) };
    }
    case "get_today_activity": {
      const activity = await todayActivity(data, context.today);
      memory.today = activity;
      return {
        debts: activity.debtCount,
        debt_sum: activity.debtSum,
        payments: activity.paymentCount,
        payment_sum: activity.paymentSum,
        list: activity.items.slice(0, 15).map((item) => ({ name: item.name, type: item.type, amount: item.amount, note: item.note ?? "" })),
        ...(activity.partial ? { note: "Only the first customers were checked." } : {}),
      };
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}

function cardFor(show: Show, args: Record<string, unknown>, data: AssistantData, memory: ToolMemory): AssistantCard | undefined {
  switch (show) {
    case "summary":
      return memory.summary;
    case "customer": {
      const id = Number(args.customer_id);
      const remembered = memory.customers.get(id);
      if (remembered) return remembered;
      const customer = data.customers().find((item) => item.id === id);
      return customer ? { type: "customer", customer, history: [] } : undefined;
    }
    case "due_today":
    case "overdue":
    case "top_debtors":
      return memory.lists[show];
    case "today":
      return memory.today ? { type: "today", activity: memory.today } : undefined;
    default:
      return undefined;
  }
}

function findById(data: AssistantData, id: unknown): Customer | undefined {
  const number = Number(id);
  return Number.isFinite(number) ? data.customers().find((customer) => customer.id === number) : undefined;
}

function readDate(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/**
 * Turns an action tool's call into what the user sees. `null` when the call
 * cannot be shown as asked; the caller answers with the text instead.
 */
export function actionToReply(
  name: string,
  args: Record<string, unknown>,
  data: AssistantData,
  context: AssistantContext,
  memory: ToolMemory,
): AssistantReply | null {
  const said = typeof args.transcript === "string" ? args.transcript.trim() : undefined;
  const text = typeof args.text === "string" ? args.text.trim() : "";
  switch (name) {
    case "respond": {
      const show = (SHOW as readonly string[]).includes(String(args.show)) ? (args.show as Show) : "none";
      return { kind: "answer", transcript: said, text, card: cardFor(show, args, data, memory) };
    }
    case "propose_transaction": {
      if (context.readOnly) return null;
      const amount = Number(args.amount);
      const type = args.type === "payment" ? "payment" : args.type === "debt" ? "debt" : null;
      const spokenName = String(args.customer_name ?? "").trim();
      if (!type || !Number.isFinite(amount) || amount <= 0 || !spokenName) return null;
      const known = findById(data, args.customer_id);
      const resolution = known
        ? ({ status: "found", customer: known } as const)
        : resolveCustomer(spokenName, data.customers());
      return {
        kind: "proposal",
        transcript: said,
        text,
        proposal: {
          type,
          amount,
          note: String(args.note ?? "").trim(),
          dueDate: type === "debt" ? readDate(args.due_date) : null,
          spokenName,
          resolution,
        },
      };
    }
    case "open_screen": {
      const screen = SCREENS.includes(args.screen as AssistantScreen) ? (args.screen as AssistantScreen) : null;
      if (!screen) return null;
      if (screen === "customer") {
        const customer = findById(data, args.customer_id);
        if (!customer) return null;
        return { kind: "navigate", transcript: said, text, screen, customerId: customer.id };
      }
      if (screen === "sms" && !context.canOpenSms) return null;
      return { kind: "navigate", transcript: said, text, screen };
    }
    case "change_language": {
      const locale = LOCALES.includes(args.locale as Locale) ? (args.locale as Locale) : null;
      return locale ? { kind: "language", transcript: said, text, locale } : null;
    }
    case "send_sms_reminder": {
      if (!context.canOpenSms) return null;
      let customer = findById(data, args.customer_id);
      if (!customer) {
        const resolution = resolveCustomer(String(args.customer_name ?? ""), data.customers());
        if (resolution.status !== "found") return null;
        customer = resolution.customer;
      }
      return { kind: "sms", transcript: said, text, customer };
    }
    default:
      return null;
  }
}
