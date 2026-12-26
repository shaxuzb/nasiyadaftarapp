import {
  keepPreviousData,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { queryKeys } from "../../../core/query/queryKeys";
import { useRefetchInvalidatedOnFocus } from "../../../hooks/useRefetchInvalidatedOnFocus";
import {
  getDebtSmsHistory,
  getDebtSmsQueue,
  getAutoReminderSettings,
  updateAutoReminderSettings,
  cancelDebtSmsQueueItem,
  getDebtSmsTemplate,
  getSmsRecipients,
  sendBulkDebtSms,
  sendDebtSms,
} from "../services/clientSmsService";
import type {
  PagedResult,
  SmsHistoryFilters,
  SmsRecipient,
  SmsRecipientFilters,
} from "../types";
import { markRecipientsSentToday } from "../utils/recipientSelection";
import { getClientSmsCapabilities } from "../utils/smsPermissions";

function useSmsScope() {
  const { user, currentOrganization } = useAuth();
  const organizationScope = getOrganizationQueryScope(
    user?.id,
    currentOrganization?.id,
  );
  return {
    user,
    ...organizationScope,
    capabilities: getClientSmsCapabilities(
      user?.permissions,
      user?.subscription,
    ),
  };
}

export function useSmsRecipients(filters: SmsRecipientFilters) {
  const { enabled, scope, capabilities } = useSmsScope();
  const queryKey = queryKeys.clientSmsRecipients(scope, filters);
  // Customers and payments change it from other tabs; see clientInvalidation.
  useRefetchInvalidatedOnFocus(queryKey);
  return useQuery({
    queryKey,
    queryFn: ({ signal }) => getSmsRecipients(filters, signal),
    enabled: enabled && capabilities.canView,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useSmsHistory(filters: SmsHistoryFilters) {
  const { enabled, scope, capabilities } = useSmsScope();
  return useQuery({
    queryKey: queryKeys.clientSmsHistory(scope, filters),
    queryFn: ({ signal }) => getDebtSmsHistory(filters, signal),
    enabled: enabled && capabilities.canViewHistory,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useAutoReminderSettings() {
  const { enabled, scope } = useSmsScope();
  return useQuery({
    queryKey: queryKeys.clientSmsAutoReminder(scope),
    queryFn: ({ signal }) => getAutoReminderSettings(signal),
    enabled,
    staleTime: 60_000,
  });
}

const AUTO_REMINDER_UPDATE_KEY = ["client-sms", "auto-reminder", "update"] as const;

/** Two cards write the same settings: one waits for the other, or it would send back old values. */
export function useIsSavingAutoReminder() {
  return useIsMutating({ mutationKey: AUTO_REMINDER_UPDATE_KEY }) > 0;
}

export function useUpdateAutoReminderSettings() {
  const queryClient = useQueryClient();
  const { scope } = useSmsScope();
  return useMutation({
    mutationKey: AUTO_REMINDER_UPDATE_KEY,
    mutationFn: updateAutoReminderSettings,
    onSuccess: () => queryClient.invalidateQueries({
      queryKey: queryKeys.clientSmsAutoReminder(scope),
    }),
  });
}

export function useSmsQueue() {
  const { enabled, scope, capabilities } = useSmsScope();
  return useQuery({ queryKey: queryKeys.clientSmsQueue(scope), queryFn: ({ signal }) => getDebtSmsQueue(signal), enabled: enabled && capabilities.canViewHistory, staleTime: 30_000 });
}

export function useCancelQueuedSms() {
  const queryClient = useQueryClient();
  const { scope } = useSmsScope();
  return useMutation({ mutationFn: cancelDebtSmsQueueItem, onSuccess: () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.clientSmsQueue(scope) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.clientSmsHistoryRoot(scope) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.clientSmsRecipientsRoot(scope) });
  }});
}

export function useSmsTemplate() {
  const { enabled, scope, capabilities } = useSmsScope();
  return useQuery({
    queryKey: queryKeys.clientSmsTemplate(scope),
    queryFn: ({ signal }) => getDebtSmsTemplate(signal),
    enabled:
      enabled &&
      capabilities.canView &&
      (capabilities.canSendOne || capabilities.canSendBulk),
    staleTime: 5 * 60_000,
  });
}

function useSmsInvalidation() {
  const queryClient = useQueryClient();
  const { scope } = useSmsScope();
  const { refreshSubscription } = useAuth();
  return async () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.clientSmsRecipientsRoot(scope),
    });
    void queryClient.invalidateQueries({
      queryKey: queryKeys.clientSmsHistoryRoot(scope),
    });
    void queryClient.invalidateQueries({ queryKey: queryKeys.clientSmsQueue(scope) });
    // Sending from the shop's own phone uses up its numbers for today.
    void queryClient.invalidateQueries({ queryKey: queryKeys.clientSmsDevices(scope) });
    try {
      await refreshSubscription();
    } catch {
      // The send itself already succeeded; a quota refresh can retry on the next screen focus.
    }
  };
}

export function useSendDebtSms() {
  const queryClient = useQueryClient();
  const { scope } = useSmsScope();
  const invalidate = useSmsInvalidation();
  return useMutation({
    mutationFn: sendDebtSms,
    onSuccess: (result, clientId) => {
      // A queued SMS is not sent: don't mark it as delivered in the cache.
      if (["sent", "success"].includes(result.status.toLowerCase())) queryClient.setQueriesData<PagedResult<SmsRecipient>>(
        { queryKey: queryKeys.clientSmsRecipientsRoot(scope) },
        (page) =>
          page && {
            ...page,
            results: markRecipientsSentToday(page.results, new Set([clientId])),
          },
      );
      return invalidate();
    },
    // A rejection usually means the list was stale and the client already had
    // today's SMS; refetching makes the badge appear.
    onError: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.clientSmsRecipientsRoot(scope),
      });
    },
  });
}

export function useSendBulkDebtSms() {
  const invalidate = useSmsInvalidation();
  return useMutation({ mutationFn: sendBulkDebtSms, onSuccess: invalidate });
}
