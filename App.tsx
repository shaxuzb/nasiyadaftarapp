import "react-native-gesture-handler";
import React from "react";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { AppProvider } from "./src/context/AppContext";
import { AuthProvider } from "./src/context/AuthContext";
import { ConfirmDialogProvider } from "./src/context/ConfirmDialogContext";
import { ToastProvider } from "./src/context/ToastContext";
import { AppNavigator } from "./src/navigation";
import { useTheme } from "./src/hooks/useTheme";
import { ThemeProvider, useThemeContext } from "./src/context/ThemeContext";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./src/core/query/queryClient";
import { NetworkProvider } from "./src/core/network/NetworkProvider";
import { BottomSheetProvider } from "./src/bottom-sheet";
import { AppUpdateGate } from "./src/modules/app-update";
import { AppErrorBoundary } from "./src/components/AppErrorBoundary";
import { AccountSecurityProvider } from "./src/modules/account/context/AccountSecurityContext";
import { AppLockProvider } from "./src/modules/pin-auth/context/AppLockContext";
import { OfferAcceptanceGate } from "./src/modules/offer/components/OfferAcceptanceGate";
import { PaymentRecoveryGate } from "./src/modules/payments/components/PaymentRecoveryGate";
import { AppSetupProvider } from "./src/modules/setup/context/AppSetupContext";
import { OfflineSyncController } from "./src/modules/offline/components/OfflineSyncController";
import { RealtimeController } from "./src/modules/realtime/RealtimeController";
import { ServerHealthMonitor } from "./src/modules/offline/components/ServerHealthMonitor";
import { ConnectionNoticeModal } from "./src/modules/offline/components/ConnectionNoticeModal";
import { QuickMenuDrawer } from "./src/components/QuickMenuDrawer";
import { OrganizationCurrencySetupGate } from "./src/modules/currency/components/OrganizationCurrencySetupGate";
import { LanguageProvider } from "./src/i18n";
import { PushNotificationProvider } from "./src/modules/push/context/PushNotificationContext";
import { LegalDocumentProvider } from "./src/modules/legal/LegalDocumentProvider";

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ThemedApp />
      </LanguageProvider>
    </ThemeProvider>
  );
}

function ThemedApp() {
  const theme = useTheme();
  const { resolvedScheme } = useThemeContext();

  return (
    <AppErrorBoundary theme={theme}>
      <QueryClientProvider client={queryClient}>
        <NetworkProvider>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
              <ToastProvider>
                <KeyboardProvider>
                  <AuthProvider>
                    <PushNotificationProvider>
                      <AppLockProvider>
                        <AccountSecurityProvider>
                          <AppProvider>
                            <AppSetupProvider>
                              <LegalDocumentProvider>
                              <BottomSheetModalProvider>
                                <ConfirmDialogProvider>
                                  <BottomSheetProvider>
                                    <AppUpdateGate>
                                      <PaymentRecoveryGate enabled={true} />
                                      <ServerHealthMonitor />
                                      <OfflineSyncController />
                                      <RealtimeController />
                                      <ConnectionNoticeModal />
                                      <StatusBar
                                        style={
                                          resolvedScheme === "dark"
                                            ? "light"
                                            : "dark"
                                        }
                                        backgroundColor={theme.background}
                                      />
                                      <AppNavigator />
                                      <OfferAcceptanceGate />
                                      <OrganizationCurrencySetupGate />
                                      {/* Over the screens, under the sheets it opens. */}
                                      <QuickMenuDrawer />
                                    </AppUpdateGate>
                                  </BottomSheetProvider>
                                </ConfirmDialogProvider>
                              </BottomSheetModalProvider>
                              </LegalDocumentProvider>
                            </AppSetupProvider>
                          </AppProvider>
                        </AccountSecurityProvider>
                      </AppLockProvider>
                    </PushNotificationProvider>
                  </AuthProvider>
                </KeyboardProvider>
              </ToastProvider>
            </SafeAreaProvider>
          </GestureHandlerRootView>
        </NetworkProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
