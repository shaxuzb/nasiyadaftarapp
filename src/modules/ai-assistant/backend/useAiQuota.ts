import { useCallback } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys, type QueryScope } from "../../../core/query/queryKeys";
import { useTranslation } from "../../../i18n";
import { formatDateOnly } from "../../../i18n/calendarLabels";
import { navigationRef } from "../../../navigation/navigationRef";
import { useOrganizationRole } from "../../organization/hooks/useOrganizationRole";
import { useCurrentSubscription } from "../../subscription/hooks/useSubscription";
import { isPaidPlanCode } from "../../subscription/utils/upgradeOptions";
import { getAiQuota } from "./aiApi";
import type { AiQuota } from "./aiContract";

/**
 * How many AI actions are left. Asked once and then kept up to date from the
 * assistant's own answers; the server is the one that counts and refuses.
 */
export function useAiQuota(wanted = true) {
  const { user, currentOrganization } = useAuth();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const { data, refetch } = useQuery({
    queryKey: queryKeys.subscriptionAi(scope),
    queryFn: ({ signal }) => getAiQuota(signal),
    enabled: enabled && wanted,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const quota = data ?? null;
  const empty = quota?.remaining === 0;
  /**
   * False when nothing is left, so nobody speaks for a minute in vain. Zero is
   * checked again first: a plan may have been bought on another phone.
   */
  const canUse = useCallback(async () => {
    if (!empty) return true;
    return (await refetch()).data?.remaining !== 0;
  }, [empty, refetch]);
  return { quota, canUse };
}

/** After an AI action: what the answer said is left, or ask again when it did not say. */
export function noteAiQuota(queryClient: QueryClient, scope: QueryScope, quota: AiQuota | null) {
  const queryKey = queryKeys.subscriptionAi(scope);
  if (quota) queryClient.setQueryData(queryKey, quota);
  else void queryClient.invalidateQueries({ queryKey });
}

/**
 * What can be done once the plan's AI actions are used up: when they renew,
 * and for an owner on the free plan, the way to a bigger one. Staff work on
 * the owner's plan, so there is nothing for them to buy.
 */
export function useAiLimit(quota: AiQuota | null, closeSheet: SheetRenderProps<"voiceEntry">["closeSheet"]) {
  const { t } = useTranslation();
  const { isOwner } = useOrganizationRole();
  const { data: subscription } = useCurrentSubscription();
  const day = quota?.periodEnd ? formatDateOnly(quota.periodEnd, t) : "";
  const upgrade = () =>
    closeSheet(() => {
      if (navigationRef.isReady() && navigationRef.getRootState()?.routeNames.includes("Subscription")) {
        navigationRef.navigate("Subscription");
      }
    });
  return {
    renews: day ? t("ai.quota.renews", { date: day }) : null,
    upgrade: isOwner && subscription && !isPaidPlanCode(subscription.planCode) ? upgrade : null,
  };
}
