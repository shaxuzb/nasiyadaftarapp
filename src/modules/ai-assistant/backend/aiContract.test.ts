import assert from "node:assert/strict";
// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { activeWarnings, aiErrorKey, availabilityFrom, isAiRoute, isEmptyProposal, otherClientNamed, readAnalysisJob, readVoiceProposal, readableAmounts } from "./aiContract.ts";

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
assert.deepEqual(queued.metrics?.aging, [0, 0, 0, 0, 3]);
assert.equal(readAnalysisJob({ status: "Completed", result: { summary: "Yaxshi", risks: ["a", ""] } }).result?.risks.length, 1);
assert.equal(readAnalysisJob({ status: "Completed", result: null }).state, "failed");
assert.equal(readAnalysisJob({ status: "Failed", errorCode: "x" }).state, "failed");

const som = (amount: number) => `${amount} so'm`;
assert.equal(readableAmounts("30 kunda 300000.00 UZS berilgan, 0 UZS qaytgan", "UZS", som), "30 kunda 300000 so'm berilgan, 0 so'm qaytgan");
assert.equal(readableAmounts("Qarz 1 450 000 UZS", "UZS", som), "Qarz 1450000 so'm");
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
assert.equal(aiErrorKey(http(422, "no_data")), "ai.analysis.noData");
assert.equal(aiErrorKey({ code: "ECONNABORTED" }), "ai.errors.busy");
assert.equal(aiErrorKey({ code: "ERR_NETWORK" }), "ai.errors.network");

assert.equal(isAiRoute("/debt/voice-parse"), true);
assert.equal(isAiRoute("/clients/5/ai-analysis/abc"), true);
assert.equal(isAiRoute("/clients/5"), false);
console.log("AI contract: voice proposals, analysis jobs and error codes passed");
