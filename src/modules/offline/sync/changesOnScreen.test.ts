import assert from "node:assert/strict";
// @ts-expect-error This standalone Node test imports the TypeScript module directly.
import { changeCustomer, changeCustomers, changeHistory, customersToReadInFull, removedCustomers, withoutDeleted } from "./changesOnScreen.ts";
import type { ChangesPage, SyncedClient, SyncedTransaction } from "./syncTypes";

const client = (id: number, currentBalance: number, fullName = `C${id}`): SyncedClient => ({
  id, uuid: `u${id}`, fullName, phone: "+998", note: "", currentBalance, createdAt: "2026-12-26", version: 1,
});
const debt = (id: number, clientId: number, amount = 10, date = "2026-12-20"): SyncedTransaction => ({
  id, uuid: `t${id}`, clientId, clientUuid: `u${clientId}`, type: "debt", amount, date, note: "", dueDate: null, createdAt: null, version: 1,
});
const page = (part: Partial<ChangesPage>): ChangesPage => ({
  organizationId: 1, clients: [], transactions: [], deletedClientUuids: [], deletedTransactionUuids: [], cursor: "1:2", hasMore: false, ...part,
});
const list = [1, 2, 3].map((id) => ({
  id, uuid: `u${id}`, fullName: `C${id}`, phone: "+998", note: "", currentBalance: 100, createdAt: "2026-01-01",
  isBlacklisted: id === 2, overdueBalance: 0, blacklistedOrganizationCount: 0, blacklistedOrganizations: [],
}));

// Only the named row is a new object.
const changed = changeCustomers(list, page({ clients: [client(2, 40)] }));
assert.equal(changed[0], list[0]);
assert.equal(changed[2], list[2]);
assert.deepEqual([changed[1].currentBalance, changed[1].isBlacklisted, changed[1].createdAt], [40, true, "2026-01-01"]);

// Nothing different: the very same list, so nothing is drawn again.
assert.equal(changeCustomers(list, page({ clients: [client(2, 100)] })), list);
assert.equal(changeCustomers(list, page({ transactions: [debt(1, 1)] })), list);
assert.equal(changeCustomer(list[0], page({ clients: [client(1, 100)] })), list[0]);

// New ones come first, newest first; a removed one goes; one new and removed never shows.
const mixed = changeCustomers(list, page({ clients: [client(8, 1), client(9, 1), client(10, 1)], deletedClientUuids: ["u1", "u10"] }));
assert.deepEqual(mixed.map((item: { id: number }) => item.id), [9, 8, 2, 3]);
assert.deepEqual(removedCustomers(list, page({ deletedClientUuids: ["u1", "zz"] })).map((item: { id: number }) => item.id), [1]);

// History: by uuid or id, no doubles, other customers' debts left out.
const history = [{ id: 5, customerId: 1, type: "debt" as const, amount: 10, date: "2026-12-20", note: "", uuid: "t5" }];
assert.equal(changeHistory(history, 1, page({ transactions: [debt(5, 1), debt(6, 2)] })), history);
assert.deepEqual(
  changeHistory(history, 1, page({ transactions: [debt(5, 1), debt(7, 1), debt(8, 1)] })).map((item: { id: number }) => item.id),
  [8, 7, 5],
);
assert.equal(changeHistory(history, 1, page({ transactions: [debt(5, 1, 99)] }))[0].amount, 99);

// A deleted debt goes; none deleted, the same history.
assert.deepEqual(withoutDeleted(history, page({ deletedTransactionUuids: ["t5"] })), []);
assert.equal(withoutDeleted(history, page({ deletedTransactionUuids: ["zz"] })), history);

// Late or blacklisted before: asked for in full.
assert.deepEqual(customersToReadInFull(list, page({ clients: [client(1, 0), client(2, 0)] })), [2]);

console.log("Changes on screen: only changed rows, new, removed, history without doubles passed");
