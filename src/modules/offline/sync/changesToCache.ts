import type { QueryClient, QueryKey } from "@tanstack/react-query";

import { invalidateClientDependentTabs } from "../../../core/query/clientInvalidation";
import { queryKeys, type QueryScope } from "../../../core/query/queryKeys";
import { getClientById } from "../../clients/services/clientsService";
import type { Customer } from "../../clients/types";
import type { Transaction } from "../../transactions/types";
import { applyChangesPage, saveCustomer } from "../db/savedDataRepository";
import {
  changeCustomer,
  changeCustomers,
  changeHistory,
  customersToReadInFull,
  removedCustomers,
  withoutDeleted,
} from "./changesOnScreen";
import { reportCustomersRemoved } from "../state/removedCustomers";
import type { ChangesPage } from "./syncTypes";

/** More than this many late customers changed at once: the list is read again instead. */
const READ_IN_FULL_AT_MOST = 5;

/** What the pages of one round brought. */
export interface ScreenChanges {
  changed: boolean;
  readInFull: Set<number>;
}

export const noScreenChanges = (): ScreenChanges => ({ changed: false, readInFull: new Set() });

/** Puts new rows into a query already loaded; its age and "stale" mark stay. */
function change<T>(queryClient: QueryClient, queryKey: QueryKey, update: (data: T) => T): boolean {
  const state = queryClient.getQueryState<T>(queryKey);
  if (state?.data === undefined) return false;
  const next = update(state.data);
  if (next === state.data) return false;
  queryClient.setQueryData<T>(queryKey, next, { updatedAt: state.dataUpdatedAt });
  if (state.isInvalidated) {
    void queryClient.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
  }
  return true;
}

/**
 * One page of changes onto the screens: the list, and an open customer with
 * their history. A request already on its way may have been answered before
 * this change, and would bring the old row back; the page is laid over its
 * answer too.
 */
export function showChangesPage(
  queryClient: QueryClient,
  scope: QueryScope,
  page: ChangesPage,
  result: ScreenChanges,
): void {
  if (
    !page.clients.length &&
    !page.transactions.length &&
    !page.deletedClientUuids.length &&
    !page.deletedTransactionUuids.length
  ) {
    return;
  }
  // Even when the rows are already right (this phone wrote them): the lists and
  // reports worked out from them are not.
  result.changed = true;
  const cache = queryClient.getQueryCache();
  const list = queryClient.getQueryData<Customer[]>(queryKeys.clients(scope)) ?? [];
  const removed = removedCustomers(list, page);
  for (const id of customersToReadInFull(list, page)) result.readInFull.add(id);

  const steps: { queryKey: QueryKey; run: () => boolean }[] = [];
  const step = <T>(queryKey: QueryKey, update: (data: T) => T) =>
    steps.push({ queryKey, run: () => change<T>(queryClient, queryKey, update) });

  if (page.clients.length || page.deletedClientUuids.length) {
    step<Customer[]>(queryKeys.clients(scope), (customers) => changeCustomers(customers, page));
  }
  for (const { id } of page.clients) {
    if (cache.find({ queryKey: queryKeys.client(scope, id) })) {
      step<Customer>(queryKeys.client(scope, id), (customer) => changeCustomer(customer, page));
    }
  }
  for (const id of new Set(page.transactions.map((transaction) => transaction.clientId))) {
    if (cache.find({ queryKey: queryKeys.transactionHistory(scope, id) })) {
      step<Transaction[]>(queryKeys.transactionHistory(scope, id), (history) => changeHistory(history, id, page));
    }
  }

  if (page.deletedTransactionUuids.length) {
    // The page names them without their customer: any open history may have one.
    for (const { queryKey } of cache.findAll({ queryKey: [...queryKeys.transactions(scope), "history"] })) {
      step<Transaction[]>(queryKey, (history) => withoutDeleted(history, page));
    }
  }

  for (const { queryKey, run } of steps) {
    run();
    const query = cache.find({ queryKey });
    if (query?.state.fetchStatus !== "fetching") continue;
    // After the answer is on screen and in the phone's copy (saved a tick later).
    const again = () =>
      setTimeout(() => {
        if (run()) void applyChangesPage(scope, { ...page, cursor: null }).catch(() => undefined);
      }, 0);
    query.promise?.then(again, () => undefined);
  }

  if (removed.length) reportCustomersRemoved(removed.map((customer) => customer.id));
}

/** Once a round's pages are all in: what is worked out from customers and debts. */
export async function finishScreenChanges(
  queryClient: QueryClient,
  scope: QueryScope,
  { changed, readInFull }: ScreenChanges,
): Promise<void> {
  if (!changed) return;
  const listKey = queryKeys.clients(scope);
  await Promise.all([
    // Search, due and overdue lists: again only if on screen. Reports and SMS
    // are marked, and read when looked at.
    queryClient.invalidateQueries({
      queryKey: listKey,
      predicate: (query) => query.queryKey.length > listKey.length,
    }),
    invalidateClientDependentTabs(queryClient, scope),
    readInFull.size > READ_IN_FULL_AT_MOST
      ? queryClient.invalidateQueries({ queryKey: listKey, exact: true })
      : Promise.all([...readInFull].map((id) => readCustomer(queryClient, scope, id))),
  ]);
}

async function readCustomer(queryClient: QueryClient, scope: QueryScope, id: number): Promise<void> {
  try {
    const customer = await getClientById(id);
    saveCustomer(scope, customer);
    change<Customer>(queryClient, queryKeys.client(scope, id), () => customer);
    change<Customer[]>(queryClient, queryKeys.clients(scope), (customers) =>
      customers.map((item) => (item.id === id ? customer : item)),
    );
  } catch {
    // The balance is already right; the late mark comes with the next list.
  }
}
