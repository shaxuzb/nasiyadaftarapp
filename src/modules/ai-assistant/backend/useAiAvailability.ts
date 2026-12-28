import { useMemo } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys, type QueryScope } from "../../../core/query/queryKeys";
import { useOrganizationAccess } from "../../organization/hooks/useOrganizationAccess";
import { probeAssistant } from "./aiApi";
import { aiErrorKey, availabilityFrom } from "./aiContract";

const key = (scope: QueryScope) => ["ai-availability", scope] as const;

export interface AiAvailability {
  /** Speech fills the debt or payment form. */
  voice: boolean;
  clientAnalysis: boolean;
  shopAnalysis: boolean;
}

/**
 * What the backend assistant offers this user in this shop. Asked once per
 * shop and kept; until it is known, and when it is off, everything is false
 * and the app looks as it did without it.
 */
export function useAiAvailability(): AiAvailability {
  const { user, currentOrganization } = useAuth();
  const { readOnly } = useOrganizationAccess();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const permissions = user?.permissions;
  const { voice, client, shop } = useMemo(() => {
    const has = new Set(permissions ?? []);
    return { voice: has.has("TRANSACTION_CREATE"), client: has.has("CLIENT_VIEW_DETAIL"), shop: has.has("DEBTBOOK_REPORT_VIEW") };
  }, [permissions]);
  const { data } = useQuery({
    queryKey: key(scope),
    queryFn: async ({ signal }) => {
      // Only someone who may write a debt can ask the text endpoint. Others see
      // the analysis buttons, and lose them at the first "not configured".
      if (!voice) return true;
      try {
        await probeAssistant(signal);
        return true;
      } catch (error) {
        const available = availabilityFrom(error);
        if (available === null) throw error;
        return available;
      }
    },
    enabled: enabled && (voice || client || shop),
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    retry: false,
  });
  const on = data === true;
  return useMemo(
    () => ({ voice: on && voice && !readOnly, clientAnalysis: on && client, shopAnalysis: on && shop }),
    [client, on, readOnly, shop, voice],
  );
}

/** A real request found the assistant switched off: stop offering it. */
export function noteAiFailure(queryClient: QueryClient, scope: QueryScope, error: unknown) {
  if (__DEV__) {
    // What the backend needs to find it: the code and its trace id.
    const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
    console.warn("AI request failed", response?.status ?? String(error), JSON.stringify(response?.data ?? null));
  }
  if (availabilityFrom(error) === false) queryClient.setQueryData(key(scope), false);
  if (aiErrorKey(error) === "ai.errors.planLimit") void queryClient.invalidateQueries({ queryKey: queryKeys.subscriptionAi(scope) });
}
