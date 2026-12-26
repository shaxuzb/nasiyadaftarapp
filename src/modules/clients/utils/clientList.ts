import type { Customer } from "../types";

export interface CustomerListItem {
  customer: Customer;
  balance: number;
}

function createdAtTimestamp(customer: Customer) {
  if (!customer.createdAt) return 0;
  const timestamp = Date.parse(customer.createdAt);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

/** Newest customer first; among customers created together, the higher id. */
export function sortCustomerList(
  items: readonly CustomerListItem[],
): CustomerListItem[] {
  // Each date is read once: inside the comparison it was read again for every
  // pair, which a big list felt each time a customer changed.
  return items
    .map((item) => ({ item, createdAt: createdAtTimestamp(item.customer) }))
    .sort((left, right) => right.createdAt - left.createdAt || right.item.customer.id - left.item.customer.id)
    .map(({ item }) => item);
}

export function getClientResultCount(
  value: unknown,
  resultsLength: number,
): number {
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : resultsLength;
}
