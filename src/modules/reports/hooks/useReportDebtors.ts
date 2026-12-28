import { useEffect, useMemo, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys } from "../../../core/query/queryKeys";
import { useRefetchInvalidatedOnFocus } from "../../../hooks/useRefetchInvalidatedOnFocus";
import { getReportDebtors } from "../services/reportsService";
import { joinDebtors, type DebtorType } from "../utils/debtorsPage";

/**
 * Who owes the most, or who is late, page after page. Each list is asked for
 * when first looked at, and kept: going back to it shows it at once.
 */
export function useReportDebtors(type: DebtorType, wanted: boolean) {
  const { user, currentOrganization } = useAuth();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const queryKey = queryKeys.reportDebtors(scope, type);
  // Payments and customers change it from other tabs; see clientInvalidation.
  useRefetchInvalidatedOnFocus(queryKey);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => getReportDebtors(type, pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => last?.nextPage ?? undefined,
    enabled: enabled && wanted,
    staleTime: 60_000,
  });
  const pages = query.data?.pages;
  const debtors = useMemo(() => joinDebtors(pages ?? []), [pages]);
  // The totals, from the newest page read.
  const summary = pages?.[pages.length - 1] ?? pages?.[0] ?? null;
  // Either list answers with both counts: kept while the other one loads.
  const [known, setKnown] = useState<{ scope: typeof scope; top: number; overdue: number } | null>(null);
  const top = summary?.topCount;
  const overdue = summary?.overdueCount;
  useEffect(() => {
    if (top !== undefined && overdue !== undefined) setKnown({ scope, top, overdue });
  }, [scope, top, overdue]);
  return {
    debtors,
    summary,
    counts: known?.scope === scope ? known : null,
    /** The server does not have this list yet (404). */
    unavailable: pages !== undefined && pages[0] === null,
    error: query.error,
    isPending: query.isPending,
    /** Nothing read yet and no internet: it loads by itself once back online. */
    waitingForInternet: query.isPending && query.fetchStatus === "paused",
    refetch: query.refetch,
    fetchNextPage: query.fetchNextPage,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    isFetchNextPageError: query.isFetchNextPageError,
  };
}
