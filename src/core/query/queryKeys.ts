export type QueryScope = string | number;

export const queryKeys = {
  subscriptionRoot: () => ["subscription"] as const,
  subscriptionCurrent: (scope: QueryScope) =>
    ["subscription", scope, "current"] as const,
  /** AI actions left: under the subscription, so buying a plan refreshes it. */
  subscriptionAi: (scope: QueryScope) => ["subscription", scope, "ai"] as const,
  subscriptionPlans: () => ["subscription", "plans"] as const,
  subscriptionSmsPackages: () => ["subscription", "sms-packages"] as const,
  paymentsRoot: () => ["payments"] as const,
  paymentProviders: () => ["payments", "providers"] as const,
  paymentsHistoryRoot: () => ["payments", "history"] as const,
  paymentsHistory: (limit: number) => ["payments", "history", limit] as const,
  pendingPayment: (userId: QueryScope) => ["payments", "pending", userId] as const,
  payment: (orderId: number) => ["payments", "detail", orderId] as const,
  clientSmsRoot: () => ["client-sms"] as const,
  clientSmsTemplate: (scope: QueryScope) =>
    ["client-sms", scope, "template"] as const,
  clientSmsRecipientsRoot: (scope: QueryScope) =>
    ["client-sms", scope, "recipients"] as const,
  clientSmsRecipients: (scope: QueryScope, filters: object) =>
    ["client-sms", scope, "recipients", filters] as const,
  clientSmsProvider: (scope: QueryScope) =>
    ["client-sms", scope, "provider"] as const,
  clientSmsDevices: (scope: QueryScope) =>
    ["client-sms", scope, "devices"] as const,
  clientSmsAutoReminder: (scope: QueryScope) =>
    ["client-sms", scope, "auto-reminder"] as const,
  clientSmsQueue: (scope: QueryScope) =>
    ["client-sms", scope, "queue"] as const,
  clientSmsHistoryRoot: (scope: QueryScope) =>
    ["client-sms", scope, "history"] as const,
  clientSmsHistory: (scope: QueryScope, filters: object) =>
    ["client-sms", scope, "history", filters] as const,
  appLinks: () => ["app", "links"] as const,
  offer: () => ["offer", "info"] as const,
  offerStatus: (userId: QueryScope, scope: QueryScope) =>
    ["offer", "status", userId, scope] as const,
  organizationsRoot: () => ["organizations"] as const,
  currentOrganization: (scope: QueryScope) =>
    ["organizations", scope, "current"] as const,
  clientsRoot: () => ["clients"] as const,
  clients: (scope: QueryScope) => ["clients", scope] as const,
  clientSearchRoot: (scope: QueryScope) =>
    ["clients", scope, "search"] as const,
  clientSearch: (scope: QueryScope, search: string) =>
    ["clients", scope, "search", search] as const,
  /** Under the customers' key: any customer or debt change refreshes it. */
  dueClients: (scope: QueryScope, date: string) =>
    ["clients", scope, "due", date] as const,
  /** Under the customers' key too, for the same reason. */
  overdueClients: (scope: QueryScope, filter: string, language: string) =>
    ["clients", scope, "overdue", filter, language] as const,
  clientRoot: () => ["client"] as const,
  client: (scope: QueryScope, id: number) => ["client", scope, id] as const,
  transactionsRoot: () => ["transactions"] as const,
  transactions: (scope: QueryScope) => ["transactions", scope] as const,
  transactionHistory: (scope: QueryScope, clientId: number) =>
    ["transactions", scope, "history", clientId] as const,
  reportsRoot: () => ["reports"] as const,
  reports: (
    scope: QueryScope,
    params: { months: number; topDebtorsLimit: number },
  ) => ["reports", scope, params] as const,
  /** Under the report's key: a customer or debt change refreshes both. */
  reportDebtors: (scope: QueryScope, type: string) =>
    ["reports", scope, "debtors", type] as const,
  historyDeletedClients: (scope: QueryScope, search: string) =>
    ["history", scope, "deleted-clients", search] as const,
  historyDeletedClient: (scope: QueryScope, id: number) =>
    ["history", scope, "deleted-client", id] as const,
  historyPurchases: (userId: QueryScope) =>
    ["history", "user", userId, "purchases"] as const,
  historyOrganization: (scope: QueryScope) =>
    ["history", scope, "organization"] as const,
  staff: (scope: QueryScope) => ["organizations", scope, "staff"] as const,
  pushRoot: (scope: QueryScope) => ["push", scope] as const,
  pushNotifications: (scope: QueryScope, pageSize?: number) =>
    pageSize === undefined
      ? (["push", scope, "notifications"] as const)
      : (["push", scope, "notifications", pageSize] as const),
  pushUnreadCount: (scope: QueryScope) =>
    ["push", scope, "unread-count"] as const,
};
