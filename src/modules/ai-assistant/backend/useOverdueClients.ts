import { useMemo } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys } from "../../../core/query/queryKeys";
import { useTranslation } from "../../../i18n";
import { getOverdueClients } from "./aiApi";
import { aiLanguage, type OverdueFilter } from "./aiContract";

/** The shop's late customers, page after page. */
export function useOverdueClients(filter: OverdueFilter, wanted = true) {
  const { user, currentOrganization } = useAuth();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const { locale } = useTranslation();
  const language = aiLanguage(locale);
  const query = useInfiniteQuery({
    queryKey: queryKeys.overdueClients(scope, filter, language),
    queryFn: ({ pageParam, signal }) => getOverdueClients(filter, pageParam, language, signal),
    initialPageParam: 1,
    getNextPageParam: ({ clients, page, pageSize, total }) => (clients.length && page * pageSize < total ? page + 1 : undefined),
    enabled: enabled && wanted,
    staleTime: 60_000,
    retry: false,
  });
  const clients = useMemo(() => {
    // Someone may move between pages while they are being read.
    const seen = new Set<number>();
    return (query.data?.pages ?? []).flatMap((page) => page.clients).filter(({ id }) => !seen.has(id) && seen.add(id));
  }, [query.data]);
  return { ...query, clients, first: query.data?.pages[0] ?? null };
}
