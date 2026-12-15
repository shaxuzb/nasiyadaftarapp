import assert from "node:assert/strict";
// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { computeCustomerInsight } from "./customerInsight.ts";

const debt = (id: number, date: string, amount: number, dueDate?: string) => ({
  id, type: "debt" as const, amount, date, dueDate,
});
const pay = (id: number, date: string, amount: number) => ({
  id, type: "payment" as const, amount, date,
});

// No records: a new customer, no level.
{
  const insight = computeCustomerInsight([], "2026-12-11");
  assert.equal(insight.level, "new");
  assert.equal(insight.score, 0);
  assert.equal(insight.monthsAsCustomer, null);
  assert.equal(insight.months.length, 6);
  assert.equal(insight.months[5].month, 11, "the last month is the current one");
}

// Always pays on time: reliable.
{
  const insight = computeCustomerInsight(
    [
      debt(1, "2026-09-01T10:00:00", 100, "2026-09-10"),
      pay(2, "2026-09-07T10:00:00", 100),
      debt(3, "2026-10-01", 200, "2026-10-10"),
      pay(4, "2026-10-05", 200),
      debt(5, "2026-11-01", 300, "2026-11-10"),
      pay(6, "2026-11-09", 300),
      debt(7, "2026-12-08", 350, "2026-12-20"),
    ],
    "2026-12-11",
  );
  assert.equal(insight.level, "good");
  assert.equal(insight.settledCount, 3, "the debt not yet due is left out");
  assert.equal(insight.onTimeCount, 3);
  assert.equal(insight.averagePayDays, 6);
  assert.equal(insight.overdueDays, 0);
  assert.equal(insight.totalTaken, 950);
  assert.deepEqual(insight.months.map((m) => m.state), ["none", "none", "ok", "ok", "ok", "none"]);
}

// Payments cover the oldest debt first; a late payoff counts as late.
{
  const insight = computeCustomerInsight(
    [
      debt(1, "2026-10-01", 100, "2026-10-05"),
      debt(2, "2026-10-02", 100, "2026-10-30"),
      pay(3, "2026-10-20", 200),
    ],
    "2026-12-11",
  );
  assert.equal(insight.settledCount, 2);
  assert.equal(insight.onTimeCount, 1, "the first was paid after its date");
  assert.equal(insight.level, "fair");
}

// Long overdue: risky, whatever the past.
{
  const insight = computeCustomerInsight(
    [debt(1, "2026-10-01", 800, "2026-10-25")],
    "2026-12-11",
  );
  assert.equal(insight.overdueDays, 47);
  assert.equal(insight.level, "risky");
  assert.equal(insight.score, 1);
}

// No return date: DEFAULT_TERM_DAYS applies.
{
  const insight = computeCustomerInsight(
    [debt(1, "2026-11-01", 100), pay(2, "2026-11-25", 100), debt(3, "2026-11-02", 50), pay(4, "2026-11-20", 50)],
    "2026-12-11",
  );
  assert.equal(insight.onTimeCount, 2);
  assert.equal(insight.level, "good");
}

// Blacklisted is always risky.
{
  const insight = computeCustomerInsight([], "2026-12-11", true);
  assert.equal(insight.level, "risky");
}

console.log("Customer insight tests passed");
