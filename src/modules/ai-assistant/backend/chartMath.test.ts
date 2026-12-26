import assert from "node:assert/strict";

// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { readAnalysisJob } from "./aiContract.ts";
// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { amountUnit, apart, columns, daysBetween, debtLines, dots, inUnit, nextLate, strips } from "./chartMath.ts";

assert.equal(amountUnit(228_400_000), "million");
assert.equal(inUnit(228_449_000, "million"), 228.4);
assert.equal(amountUnit(161_000), "thousand");
assert.equal(inUnit(161_000, "thousand"), 161);
assert.equal(amountUnit(900), null);

const history = [{ date: "2026-11-30", amount: 100 }, { date: "2026-12-23", amount: 200 }];
const forecast = {
  pace: [{ date: "2027-01-23", amount: 300 }, { date: "2027-02-23", amount: 400 }],
  paceText: "",
  plan: [{ date: "2027-01-23", amount: 0 }],
  planText: "",
  planMonthlyPayment: null,
  planTopDebtors: null,
};
const lines = debtLines(history, forecast, { width: 300, height: 100 });
assert.deepEqual(lines.past, [{ x: 0, y: 75 }, { x: 100, y: 50 }]);
assert.deepEqual(lines.pace[0], lines.past[1], "What is ahead starts from today");
assert.deepEqual(lines.pace[2], { x: 300, y: 0 });
assert.deepEqual(lines.plan, [{ x: 100, y: 50 }, { x: 200, y: 100 }]);
assert.deepEqual(lines.dates.map(({ x }) => x), [0, 100, 200, 300]);
assert.equal(lines.today, 1);
const flat = debtLines([{ date: "2026-12-23", amount: 0 }], { ...forecast, pace: [{ date: "2027-01-23", amount: 0 }], plan: [] }, { width: 100, height: 50 });
assert.deepEqual(flat.pace, [{ x: 0, y: 50 }, { x: 100, y: 50 }], "No debt at all is a line on the floor");
assert.deepEqual(flat.plan, []);

assert.deepEqual(strips([{ x: 0, y: 0 }, { x: 30, y: 40 }]).map(({ x, y, length }) => [x, y, length]), [[15, 20, 50]]);
assert.deepEqual(dots([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 10 }], 4), [{ x: 4, y: 0 }, { x: 5, y: 3 }, { x: 5, y: 7 }], "The gap carries over a corner");
assert.deepEqual(dots([], 4), []);
assert.deepEqual(columns([{ x: 0, y: 0 }, { x: 10, y: 10 }], 5), [{ x: 0, y: 2.5 }, { x: 5, y: 7.5 }]);

assert.deepEqual(apart(10, 60, 16, 100), [10, 60]);
assert.deepEqual(apart(50, 50, 16, 100), [42, 58]);
assert.deepEqual(apart(99, 98, 16, 100), [100, 84], "Never pushed below the floor");

assert.equal(daysBetween("2026-12-23", "2027-01-04"), 12);
const job = (overdueAmount: number, points: object[], open = 600) =>
  readAnalysisJob({
    metrics: { totalDebt: 600, overdueAmount },
    overview: { openWithoutDueDateAmount: open, assumedTermDays: 30, insight: { overdueIfUnpaid: points } },
  });
const next = (read: ReturnType<typeof job>) => read.metrics && nextLate(read.metrics, read.overview, "2026-12-23");
const soon = [{ date: "2026-12-23", overdueAmount: 0 }, { date: "2026-12-29", overdueAmount: 600 }];
assert.deepEqual(next(job(0, soon)), { date: "2026-12-29", daysLeft: 6, term: { days: 30, gone: 0.8 } });
assert.equal(next(job(0, soon, 200))?.term, null, "Some of it has its own return day");
assert.equal(next(job(100, soon)), null, "Already late");
assert.equal(next(job(0, [])), null);
console.log("Debt chart: lines, dots, labels and the days left passed");
