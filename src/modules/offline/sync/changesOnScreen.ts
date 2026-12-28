import type { Customer } from "../../clients/types";
import type { Transaction } from "../../transactions/types";
import type { ChangesPage, SyncedClient, SyncedTransaction } from "./syncTypes";

/**
 * A page of the server's changes laid over data already on screen: only the
 * rows it names are replaced. Every other row, and the whole list when nothing
 * is different, stays the same object, so nothing else is drawn again. Pure.
 */

export function customerFromSync(item: SyncedClient, existing: Customer | null): Customer {
  return {
    // What changes do not carry (overdue, blacklist) stays as last read in full.
    isBlacklisted: false,
    overdueBalance: 0,
    blacklistedOrganizationCount: 0,
    blacklistedOrganizations: [],
    ...existing,
    id: item.id,
    uuid: item.uuid,
    fullName: item.fullName,
    phone: item.phone,
    note: item.note,
    createdAt: existing?.createdAt ?? item.createdAt ?? undefined,
    currentBalance: item.currentBalance ?? existing?.currentBalance,
  };
}

export function transactionFromSync(item: SyncedTransaction): Transaction {
  return {
    id: item.id,
    customerId: item.clientId,
    type: item.type,
    amount: item.amount,
    date: item.date,
    note: item.note,
    ...(item.dueDate ? { dueDate: item.dueDate } : {}),
    uuid: item.uuid,
  };
}

const CUSTOMER_FIELDS = ["uuid", "fullName", "phone", "note", "currentBalance"] as const;
const TRANSACTION_FIELDS = ["id", "type", "amount", "date", "note", "dueDate", "uuid"] as const;

function same<T>(left: T, right: T, fields: readonly (keyof T)[]): boolean {
  return fields.every((field) => (left[field] ?? "") === (right[field] ?? ""));
}

export function changeCustomer(customer: Customer, page: ChangesPage): Customer {
  const item = page.clients.find((client) => client.id === customer.id);
  if (!item) return customer;
  const next = customerFromSync(item, customer);
  return same(customer, next, CUSTOMER_FIELDS) ? customer : next;
}

export function changeCustomers(customers: readonly Customer[], page: ChangesPage): Customer[] {
  if (page.clients.length === 0 && page.deletedClientUuids.length === 0) return customers as Customer[];
  const incoming = new Map(page.clients.map((client) => [client.id, client]));
  const deleted = new Set(page.deletedClientUuids);
  let changed = false;
  const next: Customer[] = [];
  for (const customer of customers) {
    const item = incoming.get(customer.id);
    incoming.delete(customer.id);
    if (customer.uuid && deleted.has(customer.uuid)) {
      changed = true;
      continue;
    }
    const merged = item ? customerFromSync(item, customer) : customer;
    if (merged === customer || same(customer, merged, CUSTOMER_FIELDS)) {
      next.push(customer);
    } else {
      changed = true;
      next.push(merged);
    }
  }
  // Newest first, as the server lists them.
  const added = [...incoming.values()]
    .filter((item) => !deleted.has(item.uuid))
    .map((item) => customerFromSync(item, null))
    .sort((left, right) => right.id - left.id);
  if (added.length === 0 && !changed) return customers as Customer[];
  return [...added, ...next];
}

export function changeHistory(history: readonly Transaction[], clientId: number, page: ChangesPage): Transaction[] {
  const incoming = page.transactions.filter((item) => item.clientId === clientId).map(transactionFromSync);
  if (incoming.length === 0) return history as Transaction[];
  const byUuid = new Map(incoming.map((item) => [item.uuid, item]));
  const byId = new Map(incoming.map((item) => [item.id, item]));
  const placed = new Set<number>();
  let changed = false;
  const next = history.map((transaction) => {
    const item = (transaction.uuid ? byUuid.get(transaction.uuid) : undefined) ?? byId.get(transaction.id);
    if (!item) return transaction;
    placed.add(item.id);
    if (same(transaction, item, TRANSACTION_FIELDS)) return transaction;
    changed = true;
    return item;
  });
  const added = incoming
    .filter((item) => !placed.has(item.id))
    .sort((left, right) => (left.date === right.date ? right.id - left.id : left.date < right.date ? 1 : -1));
  if (added.length === 0 && !changed) return history as Transaction[];
  return [...added, ...next];
}

export function withoutDeleted(history: readonly Transaction[], page: ChangesPage): Transaction[] {
  const deleted = new Set(page.deletedTransactionUuids);
  const left = history.filter((transaction) => !transaction.uuid || !deleted.has(transaction.uuid));
  return left.length === history.length ? (history as Transaction[]) : left;
}

/** The customers on the list this page removes. */
export function removedCustomers(customers: readonly Customer[], page: ChangesPage): Customer[] {
  if (page.deletedClientUuids.length === 0) return [];
  const deleted = new Set(page.deletedClientUuids);
  return customers.filter((customer) => customer.uuid !== undefined && deleted.has(customer.uuid));
}

/**
 * Changed customers who were late or blacklisted: a payment can end that, and
 * the changes do not say so, so these are asked for on their own.
 */
export function customersToReadInFull(customers: readonly Customer[], page: ChangesPage): number[] {
  if (page.clients.length === 0) return [];
  const touched = new Set(page.clients.map((client) => client.id));
  return customers
    .filter(
      (customer) =>
        touched.has(customer.id) &&
        (customer.isBlacklisted === true ||
          (customer.overdueBalance ?? 0) > 0 ||
          (customer.blacklistedOrganizationCount ?? 0) > 0),
    )
    .map((customer) => customer.id);
}
