import assert from "node:assert/strict";
// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { activeWarnings, aiErrorKey, availabilityFrom, isAiRoute, isEmptyProposal, otherClientNamed, readAnalysisJob, readOverduePage, readQuota, readVoiceProposal, readableAmounts, shownTone, splitLead, openQuestion, withClient, withConnection, isUnreachable } from "./aiContract.ts";

const TODAY = "2026-12-15";
const answer = {
  transcript: "Akmal akaga ikki yarim million so'm qarz yoz",
  formType: "debt",
  amount: 2500000,
  dueDate: "2027-01-10",
  description: null,
  client: {
    status: "requiresClientSelection",
    matched: null,
    candidates: [{ id: 9101, fullName: "Akmal Karimov", currentBalance: 1100000 }, { id: null, fullName: "x" }],
    suggestedName: "Akmal aka",
  },
  warnings: ["currency_assumed_organization"],
};

const choose = readVoiceProposal(answer, TODAY);
assert.equal(choose.amount, 2500000);
assert.equal(choose.dueDate, "2027-01-10");
assert.deepEqual(choose.warnings, [], "A warning the user can do nothing about is not shown");
assert.equal(choose.client.status === "choose" && choose.client.candidates.length, 1, "A candidate without an id is dropped");
assert.equal(otherClientNamed(choose, 9101), null);
assert.deepEqual(otherClientNamed(choose, 5), { name: "Akmal aka", client: null });

const matched = readVoiceProposal({ ...answer, client: { status: "matched", matched: { id: 7, fullName: "Ali", currentBalance: 5 } } }, TODAY);
assert.equal(otherClientNamed(matched, 7), null);
assert.equal(otherClientNamed(matched, 8)?.client?.id, 7);

assert.equal(readVoiceProposal({ ...answer, warnings: ["currency_mismatch"] }, TODAY).amount, null, "100 dollars is never 100 so'm");
assert.equal(readVoiceProposal({ ...answer, formType: "payment" }, TODAY).dueDate, null, "A payment has no return date");
assert.equal(readVoiceProposal({ ...answer, dueDate: "2026-12-01" }, TODAY).dueDate, null);
assert.equal(readVoiceProposal({ ...answer, formType: null }, TODAY).type, null);
assert.equal(readVoiceProposal({ client: { status: "notFound", suggestedName: "Sardor" } }, TODAY).client.status, "notFound");
assert.equal(isEmptyProposal(readVoiceProposal({}, TODAY)), true);
assert.equal(isEmptyProposal(choose), false);

assert.deepEqual(activeWarnings(["overBalance", "dueBefore"], 200, 200), ["overBalance", "dueBefore"]);
assert.deepEqual(activeWarnings(["overBalance", "dueBefore"], 200, 100), ["dueBefore"], "Editing the amount clears its warning");
assert.deepEqual(activeWarnings(["currency"], null, 0), ["currency"]);

const queued = readAnalysisJob({ jobId: "j", status: "Queued", pollAfterMs: 10, metrics: { totalDebt: 10, onTimeRepaymentRate: null, aging: { d90Plus: 3 } } });
assert.equal(queued.state, "running");
assert.equal(queued.pollAfterMs, 1500);
assert.equal(queued.metrics?.onTimeRepaymentRate, null, "Not enough data is not zero");
assert.equal(readAnalysisJob({ status: "Completed", result: { summary: "Yaxshi", recommendations: ["a", ""] } }).result?.recommendations.length, 1);
assert.equal(readAnalysisJob({ status: "Completed", result: null }).state, "failed");
assert.equal(readAnalysisJob({ status: "Failed", errorCode: "x" }).state, "failed");
assert.equal(readableAmounts("UZS: qarzning 47.1% qismi", "UZS", String), "qarzning 47.1% qismi");
assert.deepEqual(splitLead("Qarz 47.1% kechikkan. Asosiy xavf shu."), ["Qarz 47.1% kechikkan.", "Asosiy xavf shu."]);
assert.deepEqual(splitLead("Bitta gap."), ["Bitta gap.", ""]);
assert.deepEqual(splitLead("Qarz ko'paydi. 400 000 so'm kechikkan."), ["Qarz ko'paydi.", "400 000 so'm kechikkan."], "A sentence may open with a number");
assert.deepEqual(splitLead("Qarz 16 dek. 2026 kuni"), ["Qarz 16 dek. 2026 kuni", ""], "A date is not the end of one");
assert.equal(queued.queued, true);
assert.equal(queued.problem, null);
// The server's template is shown, but never passed off as the assistant's answer.
const template = readAnalysisJob({ status: "Completed", source: "Fallback", result: { summary: "Shablon", source: "Fallback", fallbackReason: "ai_invalid_output" } });
assert.equal(template.state, "done");
assert.equal(template.result?.template, true);
assert.equal(readAnalysisJob({ status: "Failed", errorCode: "ai_budget_exceeded" }).problem, "ai.errors.busy", "The server's budget is not the shop's limit: nothing to buy");
const limited = readAnalysisJob({ status: "Completed", result: { summary: "S", source: "Fallback", fallbackReason: "ai_plan_limit_exceeded" } });
assert.equal(limited.result, null);
assert.equal(limited.problem, "ai.errors.planLimit", "The limit is said, not hidden behind a template");
assert.equal(readAnalysisJob({ status: "Failed", errorCode: "ai_plan_limit_exceeded" }).problem, "ai.errors.planLimit");
assert.deepEqual(readAnalysisJob({ status: "Queued", quota: { limit: 10, used: 3, remaining: 7, periodEnd: "2027-01-10" } }).quota, { limit: 10, remaining: 7, periodEnd: "2027-01-10" });
assert.deepEqual(readQuota({ limit: 10, used: 12 }), { limit: 10, remaining: 0, periodEnd: null }, "Never below zero");
assert.equal(readQuota({ limit: null, used: 5 }), null, "No limit, nothing to count");
assert.equal(readQuota(undefined), null, "An older server says nothing");
assert.equal(readAnalysisJob({ status: "Failed", errorCode: "ai_daily_limit_exceeded" }).problem, "ai.errors.quota");
assert.equal(readAnalysisJob({ status: "Completed", result: { summary: "S", source: "Ai" } }).problem, null);

const som = (amount: number) => `${amount} so'm`;
assert.equal(readableAmounts("30 kunda 300000.00 UZS berilgan, 0 UZS qaytgan", "UZS", som), "30 kunda 300000 so'm berilgan, 0 so'm qaytgan");
assert.equal(readableAmounts("Qarz 1 450 000 UZS", "UZS", som), "Qarz 1450000 so'm");
assert.equal(readableAmounts("161 000 so'mlik qarz, 161000 so‘m turibdi", "UZS", som), "161000 so'mlik qarz, 161000 so'm turibdi");
assert.equal(readableAmounts("Qarz 161,000 so'm", "UZS", som), "Qarz 161000 so'm", "Grouped by commas is still one number");
assert.equal(readableAmounts("Qarz 120,50 USD", "USD", (amount) => `${amount} $`), "Qarz 120.5 $");
assert.equal(readableAmounts("2 ta qarz, 100%", "UZS", som), "2 ta qarz, 100%");

const http = (status: number, code?: string) => ({ response: { status, data: code ? { code } : "" } });
assert.equal(availabilityFrom(http(503, "ai_not_configured")), false);
assert.equal(availabilityFrom(http(404)), false, "A server without the assistant");
assert.equal(availabilityFrom(http(404, "analysis_not_found")), true);
assert.equal(availabilityFrom(http(503, "ai_busy")), true);
assert.equal(availabilityFrom(http(502)), null);
assert.equal(availabilityFrom(http(403)), null);
assert.equal(availabilityFrom(new Error("Network")), null);

assert.equal(aiErrorKey(http(429, "ai_daily_limit_exceeded")), "ai.errors.quota");
assert.equal(aiErrorKey(http(429, "ai_plan_limit_exceeded")), "ai.errors.planLimit");
assert.equal(aiErrorKey(http(422, "no_data")), "ai.analysis.noData");
assert.equal(aiErrorKey({ code: "ECONNABORTED" }), "ai.errors.busy");
assert.equal(aiErrorKey({ code: "ERR_NETWORK" }), "ai.errors.network");

assert.equal(withConnection("ai.errors.network", "noInternet"), "ai.errors.offline");
assert.equal(withConnection("ai.errors.busy", "serverDown"), "ai.errors.serverDown");
assert.equal(withConnection("ai.errors.network", null), "ai.errors.network");
assert.equal(withConnection("ai.errors.planLimit", "noInternet"), "ai.errors.planLimit");
assert.equal(isUnreachable("ai.errors.serverDown"), true);
assert.equal(isUnreachable("ai.errors.busy"), false);
assert.equal(isUnreachable(null), false);

assert.equal(isAiRoute("/debt/voice-parse"), true);
assert.equal(isAiRoute("/ai/quota"), true);
assert.equal(isAiRoute("/clients/5/ai-analysis/abc"), true);
assert.equal(isAiRoute("/clients/5"), false);
console.log("AI contract: voice proposals, analysis jobs and error codes passed");

// ---- 2026-12-17 fields
const purchase = readVoiceProposal({
  ...answer,
  amount: 1700000,
  purchaseAmount: 2000000,
  paidAmount: 300000,
  idempotencyKey: "k-1",
  warnings: ["remainder_computed", "self_correction_applied"],
  warningMessages: ["Qoldiq hisoblandi", "Tuzatish hisobga olindi"],
}, TODAY);
assert.equal(purchase.purchaseAmount, 2000000);
assert.equal(purchase.paidAmount, 300000);
assert.equal(purchase.idempotencyKey, "k-1");
assert.deepEqual(purchase.notes, ["Tuzatish hisobga olindi"], "The breakdown says what remainder_computed would");

const payoff = readVoiceProposal({ ...answer, formType: "payment", amount: 900000, fullPayoff: true, expectedBalance: 900000 }, TODAY);
assert.equal(payoff.expectedBalance, 900000);
assert.equal(readVoiceProposal({ ...answer, fullPayoff: true, expectedBalance: 5 }, TODAY).expectedBalance, null, "Only a payment pays off");

const created = readVoiceProposal({
  transcript: "Yangi mijoz Sardor, telefoni 90 123 45 67, 300 ming qarzi bor",
  formType: "client",
  newClient: { fullName: "Sardor", phoneNumber: "+998901234567", initialBalance: 300000, note: "", idempotencyKey: "c-1" },
  client: { status: "noName", phoneMatches: [{ id: 3, fullName: "Sardor Aliyev", currentBalance: 0 }] },
  warnings: ["client_phone_exists"],
  warningMessages: ["Bu telefon bilan mijoz bor"],
}, TODAY);
assert.equal(created.kind, "client");
assert.equal(created.newClient?.phone, "+998901234567");
assert.equal(created.newClient?.initialBalance, 300000);
assert.equal(created.newClient?.idempotencyKey, "c-1");
assert.equal(created.idempotencyKey, null, "The customer's key is never the debt's");
assert.equal(created.phoneMatches[0]?.id, 3);
const unclear = readVoiceProposal(
  { formType: "client", newClient: { fullName: "Dilshod", initialBalance: 150000 }, warnings: ["opening_balance_direction_unclear", "phone_not_understood"], warningMessages: ["Qoldiq kimniki?", "Telefon tushunilmadi"] },
  TODAY,
);
assert.deepEqual(unclear.warnings, ["balanceSide"], "The card asks who owes");
assert.deepEqual(unclear.notes, ["Telefon tushunilmadi"], "Said once, not twice");
assert.equal(
  readVoiceProposal({ formType: "client", newClient: { fullName: "Dilshod", initialBalance: 100 }, warnings: ["currency_mismatch"] }, TODAY).newClient?.initialBalance,
  null,
  "100 dollars is not 100 so'm",
);
assert.deepEqual(created.notes, [], "The duplicate is shown as a list, not a note");
assert.equal(isEmptyProposal(created), false);
assert.equal(readVoiceProposal({ formType: "client", newClient: { phoneNumber: "+99890" } }, TODAY).newClient, null, "No name, nothing to create");

// ---- asked again with nothing new written
assert.equal(readAnalysisJob({ status: "Completed", cached: true }).cached, true);
assert.equal(readAnalysisJob({ status: "Queued", jobId: "j" }).cached, false);

// ---- what the server works out itself, and the three tones
assert.equal(readAnalysisJob({ status: "Queued", jobId: "j" }).overview, null, "An older server sends none");
const seen = readAnalysisJob({
  status: "Queued",
  jobId: "j",
  overview: {
    level: "attention",
    levelText: "E'tibor bering",
    comparison: { issuedCurrent: 500, issuedPrevious: 0, issuedChangePercent: null, paidCurrent: 320, paidPrevious: 360, paidChangePercent: -11.1 },
    overdueWithoutDueDateAmount: 150,
    assumedTermDays: 30,
    attentionClients: [{ id: 12, fullName: "Akmal", overdueAmount: 700, maxOverdueDays: 41, newDebtWhileOverdue: true }, { fullName: "x" }],
    habit: null,
    signals: [{ code: "a", text: "Ogoh" }, { code: "b" }],
  },
}).overview;
assert.equal(seen?.level, "attention");
assert.equal(seen?.flow?.net, 180);
assert.equal(seen?.flow?.issuedChange, null, "No percentage is made up");
assert.equal(seen?.attentionClients.length, 1);
assert.deepEqual(seen?.signals, ["Ogoh"]);
assert.equal(seen?.habit, "");
assert.equal(readAnalysisJob({ overview: { level: "new", habit: { text: "Vaqtida" } } }).overview?.habit, "Vaqtida");
assert.equal(readAnalysisJob({ overview: { level: "new" } }).overview?.level, null);
const said = readAnalysisJob({ status: "Completed", result: { tones: { serious: { summary: "J", action: "Q" }, simple: { summary: "O", action: "" }, funny: null } } });
assert.equal(said.result?.summary, "O");
assert.equal(said.result?.tones && shownTone(said.result.tones, "funny"), "simple");
assert.equal(said.result?.tones && shownTone(said.result.tones, "serious"), "serious");
assert.equal(readAnalysisJob({ status: "Completed", result: { summary: "S" } }).result?.tones, null);

// ---- where the debt is going, and the list of who is late
const ahead = readAnalysisJob({
  overview: {
    openWithoutDueDateAmount: 250,
    insight: {
      forecastReady: true,
      history: [{ date: "2026-12-23", debt: 320 }, { date: "2026-11-30T00:00:00", debt: 120 }, { debt: 5 }],
      forecast: { currentPace: [{ date: "2027-01-23", debt: 380 }], currentPaceText: "60 ko'payadi", plan: [], planTopDebtors: 10 },
      overdueIfUnpaid: null,
      findings: [
        { code: "payments_slowing", title: "Cho'zilyapti", text: "12 → 27", value: null, level: "danger", bars: [12, "19", null] },
        { code: "new_code", title: "Yangi", value: 5, level: "unknown" },
        { code: "empty" },
      ],
    },
  },
}).overview;
assert.equal(ahead?.openWithoutDueDate, 250);
assert.deepEqual(ahead?.insight?.history.map(({ date }) => date), ["2026-11-30", "2026-12-23"], "Oldest first, undated left out");
assert.deepEqual(ahead?.insight?.forecast?.pace, [{ date: "2027-01-23", amount: 380 }]);
assert.equal(ahead?.insight?.forecast?.planTopDebtors, 10);
assert.deepEqual(ahead?.insight?.overdueIfUnpaid, []);
assert.deepEqual(ahead?.insight?.findings.map(({ value, level, bars }) => [value, level, bars]), [["", "danger", [12, 19]], ["5", "attention", []]]);
assert.equal(readAnalysisJob({ overview: { insight: { forecastReady: false, history: [{ date: "2026-12-23", debt: 1 }], forecast: { currentPace: [{ date: "2027-01-23", debt: 1 }] } } } }).overview?.insight?.forecast, null, "Not ready is not drawn");
assert.equal(readAnalysisJob({ overview: { level: "good" } }).overview?.insight, null);
const titled = readAnalysisJob({ status: "Completed", result: { tones: { simple: { title: "Qiynalyapti", summary: "S", forecast: "Martda 5 mln", action: "Q" } } } });
assert.deepEqual(titled.result?.tones?.simple, { title: "Qiynalyapti", summary: "S", forecast: "Martda 5 mln", action: "Q" });

const late = readOverduePage({
  filter: "priority", total: 1, overdueAmount: 161000, priorityCount: 1, allCount: 4, neverPaidCount: 2, prioritySharePercent: 35.5, page: 1, pageSize: 20,
  items: [{ id: 463, fullName: "Temur", overdueAmount: 161000, maxOverdueDays: 4, neverPaid: true, reasonText: "4 kun kechikdi" }, { id: 5 }],
});
assert.equal(late.clients.length, 1);
assert.equal(late.clients[0].reason, "4 kun kechikdi");
assert.deepEqual(late.counts, { priority: 1, all: 4, never_paid: 2 });
assert.deepEqual(readOverduePage(null).clients, []);

// ---- 2026-12-25: the assistant says how it took it, and asks back
const karimov = { id: 11, fullName: "Akmal Karimov", currentBalance: 700000 };
const toshev = { id: 12, fullName: "Akmal Toshev", currentBalance: 0 };
const ASK = "Akmal Karimovmi yoki Akmal Toshevmi?";
const asked = readVoiceProposal({
  transcript: "Akmalga 50 ming yoz",
  understood: "Akmalga 50 000 so'm qarz",
  question: ASK,
  formType: "debt",
  amount: 50000,
  description: "un",
  dueDate: "2027-01-10",
  client: { status: "requiresClientSelection", candidates: [karimov, toshev], suggestedName: "Akmal" },
  missingFields: ["client"],
  warnings: ["ai_question", "self_correction_applied"],
  warningMessages: [ASK, "Tuzatildi"],
}, TODAY);
assert.equal(asked.understood, "Akmalga 50 000 so'm qarz");
assert.equal(asked.question, ASK);
assert.deepEqual(asked.notes, ["Tuzatildi"], "The question is not said twice");
assert.deepEqual(openQuestion(asked, 99, 50000)?.candidates.map(({ id }) => id), [11, 12]);
assert.equal(openQuestion(asked, 11, 50000), null, "The form is already that customer's");
const answered = withClient(asked, toshev);
assert.equal(answered.question, "");
assert.deepEqual([answered.amount, answered.note, answered.dueDate, answered.transcript], [50000, "un", "2027-01-10", asked.transcript], "The answer changes nothing else");
assert.equal(readVoiceProposal({ warnings: ["ai_question"], warningMessages: [ASK] }, TODAY).question, ASK);
const none = readVoiceProposal({ ...answer, understood: null, question: null }, TODAY);
assert.deepEqual([none.understood, none.question, none.nameUnsure], ["", "", false], "Null hides them");
const both = readVoiceProposal({ question: ASK, client: { status: "matched", matched: karimov, candidates: [karimov, toshev] } }, TODAY);
assert.equal(both.client.status, "choose", "Asked which one: not settled by itself");
const howMuch = readVoiceProposal({ question: "Qancha?", formType: "debt", client: { status: "matched", matched: karimov }, missingFields: ["amount"] }, TODAY);
assert.equal(isEmptyProposal(howMuch), false);
assert.equal(openQuestion(howMuch, 11, 0)?.text, "Qancha?");
assert.equal(openQuestion(howMuch, 11, 5000), null, "Typed in: answered");
assert.equal(withClient(howMuch, toshev).question, "Qancha?", "Another customer does not say how much");
const similar = readVoiceProposal({ ...answer, client: { status: "matched", matched: karimov }, warnings: ["client_name_similar"], warningMessages: ["Ism o'xshash"] }, TODAY);
assert.equal(similar.client.status, "matched");
assert.equal(similar.nameUnsure, true);
assert.deepEqual(similar.notes, [], "The badge says it");
assert.equal(withClient(similar, karimov).nameUnsure, false, "Picked by hand: nothing to check");
const paid = readVoiceProposal({ formType: "payment", fullPayoff: true, amount: 700000, expectedBalance: 700000, client: { status: "matched", matched: karimov } }, TODAY);
assert.equal(withClient(paid, karimov).expectedBalance, 700000);
const moved = withClient(paid, { ...toshev, currentBalance: 30000 });
assert.deepEqual([moved.amount, moved.expectedBalance], [30000, 30000], "All of the other customer's debt, not the first one's");
assert.deepEqual([withClient(paid, toshev).amount, withClient(paid, toshev).expectedBalance], [null, null], "Nothing owed, nothing to pay off");
assert.deepEqual([withClient({ ...paid, amount: 5000 }, { ...toshev, currentBalance: 30000 }).amount], [5000], "A typed amount stays");
console.log("AI contract: questions, what was understood and close names passed");
