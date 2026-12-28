import assert from "node:assert/strict";
// @ts-expect-error Standalone Node test imports the TypeScript module directly.
import { DEBTORS_PAGE_SIZE, joinDebtors, readDebtorsPage } from "./debtorsPage.ts";

const row = (clientId: number, more: object = {}) => ({ clientId, fullName: `Mijoz ${clientId}`, phoneNumber: null, balance: 100, overdueAmount: 0, overdueDays: 0, ...more });
const body = (rows: unknown[], more: object = {}) => ({
  topCount: 120,
  overdueCount: 2,
  totalDebt: 5_000_000,
  totalOverdue: 700_000,
  currency: "UZS",
  items: rows,
  ...more,
});

const top = readDebtorsPage(body([row(1, { overdueAmount: 500_000, overdueDays: 38 }), row(2)]), "top", 1);
assert.deepEqual([top.topCount, top.overdueCount, top.totalDebt, top.totalOverdue, top.currency], [120, 2, 5_000_000, 700_000, "UZS"]);
assert.deepEqual(top.debtors[0], { clientId: 1, fullName: "Mijoz 1", phoneNumber: "", balance: 100, overdueAmount: 500_000, overdueDays: 38 });

/* The next page: by the count of the list being read. */
assert.equal(DEBTORS_PAGE_SIZE, 50);
assert.equal(top.nextPage, 2);
assert.equal(readDebtorsPage(body([row(1)]), "top", 2).nextPage, 3);
assert.equal(readDebtorsPage(body([row(1)]), "top", 3).nextPage, null);
assert.equal(readDebtorsPage(body([row(1)]), "overdue", 1).nextPage, null);
assert.equal(readDebtorsPage(body([]), "top", 1).nextPage, null, "An empty page ends the list, whatever the count says");
assert.equal(readDebtorsPage(body([{ fullName: "" }]), "top", 1).nextPage, 2, "A dropped row does not end it");

/* Rows that cannot be shown or opened are dropped; other bad values are 0. */
const messy = readDebtorsPage(body([row(0), { clientId: 5 }, null, row(7, { balance: "250", overdueAmount: -3, overdueDays: null })]), "top", 1);
assert.deepEqual(messy.debtors.map(({ clientId, balance, overdueAmount, overdueDays }) => [clientId, balance, overdueAmount, overdueDays]), [[7, 250, 0, 0]]);
assert.throws(() => readDebtorsPage({ message: "?" }, "top", 1), "Not a list: an error, never an empty shop");
assert.equal(readDebtorsPage({ results: [row(1)] }, "top", 1).debtors.length, 1);

/* Someone who moved between pages is shown once; a page may be missing. */
assert.deepEqual(joinDebtors([top, null, readDebtorsPage(body([row(2), row(3)]), "top", 2)]).map(({ clientId }) => clientId), [1, 2, 3]);

console.log("Debtors page tests passed");
