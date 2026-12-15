import { useMemo, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useApp } from "../../../context/AppContext";
import { useAuth } from "../../../context/AuthContext";
import { useTranslation } from "../../../i18n";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys } from "../../../core/query/queryKeys";
import { useRegionalProductCapabilities } from "../../../hooks/useRegionalProductCapabilities";
import { todayDateOnly } from "../../../utils/dateOnly";
import { useMoney } from "../../currency/hooks/useMoney";
import { getClientSmsCapabilities } from "../../client-sms/utils/smsPermissions";
import { getDueClients } from "../../debt-due/services/dueClientsService";
import { useOrganizationAccess } from "../../organization/hooks/useOrganizationAccess";
import { getReports } from "../../reports/services/reportsService";
import type { AssistantContext, AssistantData } from "../types";

/**
 * What the assistant reads and the rules it works under, from the same
 * queries and caches the screens use: an answer never disagrees with them.
 */
export function useAssistantEnvironment() {
  const queryClient = useQueryClient();
  const { customers, loadCustomerHistory, addCustomer } = useApp();
  const { user, currentOrganization } = useAuth();
  const { locale } = useTranslation();
  const money = useMoney();
  const { readOnly } = useOrganizationAccess();
  const regional = useRegionalProductCapabilities();
  const organization = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const canOpenSms = regional.clientSmsVisible && getClientSmsCapabilities(user?.permissions).canView;

  // Read when a tool runs, not when the turn started: a customer added a
  // moment ago is found.
  const customersRef = useRef(customers);
  customersRef.current = customers;

  const data = useMemo<AssistantData>(
    () => ({
      customers: () => customersRef.current,
      customerHistory: (id) => loadCustomerHistory(id),
      dueClients: (date) =>
        queryClient.fetchQuery({
          queryKey: queryKeys.dueClients(organization.scope, date),
          queryFn: ({ signal }) => getDueClients(date, signal),
          staleTime: 60_000,
        }),
      reports: () =>
        queryClient.fetchQuery({
          queryKey: [...queryKeys.reportsRoot(), organization.scope, "assistant"],
          queryFn: ({ signal }) => getReports({}, signal),
          staleTime: 60_000,
        }),
    }),
    [loadCustomerHistory, organization.scope, queryClient],
  );

  const context = useMemo<AssistantContext>(
    () => ({
      locale,
      today: todayDateOnly(),
      currencyLabel: money.label,
      formatMoney: money.format,
      readOnly,
      canOpenSms,
    }),
    [canOpenSms, locale, money.format, money.label, readOnly],
  );

  return {
    data,
    context,
    addCustomer,
    queryClient,
    scope: organization.scope,
    enabled: organization.enabled,
    userId: user?.id ?? null,
    organizationId: currentOrganization?.id ?? null,
  };
}
