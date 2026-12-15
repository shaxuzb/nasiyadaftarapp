import { navigateToInternalRoute } from "../../../navigation/navigationRef";
import type { AssistantScreen } from "../types";

/** Where each screen the assistant may open lives. */
function routeFor(screen: AssistantScreen, customerId?: number) {
  switch (screen) {
    case "customers":
      return { screen: "MainTabs", tab: "Customers" } as const;
    case "reports":
      return { screen: "MainTabs", tab: "Reports" } as const;
    case "settings":
      return { screen: "MainTabs", tab: "Settings" } as const;
    case "sms":
      return { screen: "ClientSms" } as const;
    case "due_today":
      return { screen: "DueClients" } as const;
    case "history":
      return { screen: "History" } as const;
    case "notifications":
      return { screen: "Notifications" } as const;
    case "subscription":
      return { screen: "Subscription" } as const;
    case "customer":
      return { screen: "CustomerDetail", params: { customerId } } as const;
  }
}

/** Opens one of the app's screens for the assistant; false if it cannot be shown now. */
export function openAssistantScreen(
  screen: AssistantScreen,
  customerId?: number,
  params?: Record<string, unknown>,
): boolean {
  const route = routeFor(screen, customerId);
  const target = params && route.screen !== "MainTabs" ? { ...route, params } : route;
  return navigateToInternalRoute(target as Parameters<typeof navigateToInternalRoute>[0]);
}
