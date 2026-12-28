import { useMemo } from "react";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { todayDateOnly } from "../../../utils/dateOnly";
import { computeCustomerInsight, type CustomerInsight } from "../utils/customerInsight";
import { useClientHistoryQuery } from "./useClientDetail";

/**
 * The reliability summary for a customer, from their history (asked for the
 * same way the customer screen asks, so an open screen's copy is reused).
 * Null until the history is there, and for a customer only the phone has yet.
 */
export function useCustomerInsight(customerId: number, isBlacklisted: boolean): CustomerInsight | null {
  const { user, currentOrganization } = useAuth();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const history = useClientHistoryQuery(scope, customerId, enabled && customerId > 0);
  return useMemo(
    () => (history.data ? computeCustomerInsight(history.data, todayDateOnly(), isBlacklisted) : null),
    [history.data, isBlacklisted],
  );
}
