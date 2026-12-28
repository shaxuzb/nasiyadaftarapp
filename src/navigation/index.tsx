import React from "react";
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
} from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSheetFrameStyle } from "../hooks/useSheetFrameStyle";
import { useTheme } from "../hooks/useTheme";
import { useThemeContext } from "../context/ThemeContext";
import {
  ResponsiveScreen,
  renderResponsiveScreen,
} from "../components/ResponsiveScreen";

import { CustomersScreen } from "../screens/CustomersScreen";
import { ReportsScreen } from "../screens/ReportsScreen";
import { SettingsScreen } from "../screens/SettingsScreen";

import { CustomerDetailScreen } from "../screens/CustomerDetailScreen";
import { LoginScreen } from "../screens/LoginScreen";
import { PhoneAuthVerifyScreen } from "../screens/PhoneAuthVerifyScreen";
import { OrganizationSetupScreen } from "../screens/OrganizationSetupScreen";
import { OrganizationSelectScreen } from "../screens/OrganizationSelectScreen";
import { AccountSecurityScreen } from "../screens/AccountSecurityScreen";
import { PinChangeScreen } from "../modules/pin-auth/screens/PinChangeScreen";
import { ClientSmsScreen } from "../screens/ClientSmsScreen";
import { DueClientsScreen } from "../screens/DueClientsScreen";
import { HistoryScreen } from "../screens/HistoryScreen";
import { DeletedClientScreen } from "../screens/DeletedClientScreen";
import { useOrganizationRole } from "../modules/organization/hooks/useOrganizationRole";
import { ClientSmsHistoryScreen } from "../screens/ClientSmsHistoryScreen";
import { SmsSettingsScreen } from "../screens/SmsSettingsScreen";
import { BlacklistSettingsScreen } from "../screens/BlacklistSettingsScreen";
import { SubscriptionScreen } from "../screens/SubscriptionScreen";
import { PaymentHistoryScreen } from "../screens/PaymentHistoryScreen";
import { NotificationsScreen } from "../screens/NotificationsScreen";
import { NotificationSettingsScreen } from "../screens/NotificationSettingsScreen";
import { VideoLessonsScreen } from "../screens/VideoLessonsScreen";
import { WebAppScreen } from "../screens/WebAppScreen";

import {
  AuthStackParamList,
  RootStackParamList,
  MainTabParamList,
  OrganizationStackParamList,
} from "../types";
import { useAuth } from "../context/AuthContext";
import { BottomSheetBackHandler } from "../bottom-sheet";
import { PinGateScreen } from "../modules/pin-auth/screens/PinGateScreen";
import { useAppLock } from "@/modules/pin-auth/context/AppLockContext";
import { getClientSmsCapabilities } from "../modules/client-sms/utils/smsPermissions";
import { useTranslation } from "../i18n";
import { usePushNotifications } from "../modules/push/hooks/usePushNotifications";
import { useOpenNotification } from "../modules/push/hooks/useOpenNotification";
import { PushInAppBanner } from "../modules/push/components/PushInAppBanner";
import { useAppSetup } from "../modules/setup/context/AppSetupContext";
import { FirstLaunchSetup } from "../modules/setup/screens/FirstLaunchSetup";
import {
  consumeDeferredInternalRoute,
  consumePendingPushNavigation,
  navigateToInternalRoute,
  navigateToPushNotification,
  navigationRef,
} from "./navigationRef";
import { shouldMountMainNavigator } from "./appNavigatorState";
import { guardServerRoutes } from "./serverRouteGuard";
import { useRegionalProductCapabilities } from "../hooks/useRegionalProductCapabilities";
import { AiAssistantFab } from "../modules/ai-assistant/components/AiAssistantFab";
import { ms } from "../theme/scale";

const Tab = createBottomTabNavigator<MainTabParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const OrganizationStack =
  createNativeStackNavigator<OrganizationStackParamList>();

type TabRouteName = keyof MainTabParamList;
type TabIconName = React.ComponentProps<typeof Ionicons>["name"];

const TAB_ICONS: Record<
  TabRouteName,
  { active: TabIconName; inactive: TabIconName }
> = {
  Customers: { active: "people", inactive: "people-outline" },
  Reports: { active: "bar-chart", inactive: "bar-chart-outline" },
  ClientSms: {
    active: "chatbubble-ellipses",
    inactive: "chatbubble-ellipses-outline",
  },
  Settings: { active: "person", inactive: "person-outline" },
};

interface TabIconProps {
  routeName: TabRouteName;
  focused: boolean;
  color: string;
  activeBackground: string;
}

const TabIcon = React.memo(function TabIcon({
  routeName,
  focused,
  color,
  activeBackground,
}: TabIconProps) {
  const icon = TAB_ICONS[routeName];
  // The pill opens out from the middle as its tab is chosen, on the UI thread:
  // the screen behind is mounting at the same moment.
  const progress = useDerivedValue(() =>
    withTiming(focused ? 1 : 0, { duration: 200, reduceMotion: ReduceMotion.System }),
  );
  const pillStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scaleX: 0.6 + progress.get() * 0.4 }],
  }));

  return (
    <View style={styles.tabIcon}>
      <Animated.View
        style={[styles.tabPill, { backgroundColor: activeBackground }, pillStyle]}
      />
      <Ionicons
        name={focused ? icon.active : icon.inactive}
        size={22}
        color={color}
      />
    </View>
  );
});

function TabNavigator({
  initialRouteName = "Customers",
}: {
  initialRouteName?: TabRouteName;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { user } = useAuth();
  const regionalCapabilities = useRegionalProductCapabilities();
  const canViewClientSms =
    regionalCapabilities.clientSmsVisible &&
    getClientSmsCapabilities(user?.permissions).canView;
  const resolvedInitialRouteName =
    initialRouteName === "ClientSms" && !canViewClientSms
      ? "Customers"
      : initialRouteName;
  const bottomPadding = Math.max(insets.bottom, 8);
  // The bar runs edge to edge, but on a tablet its tabs gather over the
  // centred column the screens sit in, instead of spreading across the width.
  // The same side margin as a sheet's; none on a phone.
  const columnFrame = useSheetFrameStyle();
  const tabInset =
    typeof columnFrame?.marginHorizontal === "number" ? columnFrame.marginHorizontal : 0;

  return (
    <Tab.Navigator
      initialRouteName={resolvedInitialRouteName}
      screenLayout={renderResponsiveScreen}
      // The SMS tab needs the server; offline it explains why instead.
      UNSTABLE_router={guardServerRoutes}
      screenOptions={({ route }) => ({
        headerShown: false,
        lazy: true,
        freezeOnBlur: true,
        popToTopOnBlur: true,
        tabBarHideOnKeyboard: true,
        tabBarShowLabel: true,
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: {
          height: 64 + bottomPadding,
          paddingTop: 7,
          paddingBottom: bottomPadding,
          paddingHorizontal: 8 + tabInset,
          backgroundColor: theme.tabBar,
          borderTopColor: theme.tabBarBorder,
          borderTopWidth: 1,
        },
        tabBarItemStyle: styles.tabItem,
        tabBarLabelStyle: {
          fontSize: 12,
          lineHeight: 16,
          fontWeight: "700",
          marginTop: 2,
        },
        tabBarAllowFontScaling: false,
        tabBarIcon: ({ color, focused }) => {
          return (
            <TabIcon
              routeName={route.name}
              focused={focused}
              color={color}
              activeBackground={theme.primaryLight}
            />
          );
        },
      })}
    >
      <Tab.Screen
        name="Customers"
        component={CustomersScreen}
        options={{ title: t("customers.screenTitle") }}
      />
      {/* Reports are open to everyone in the shop, owner and staff alike. */}
      <Tab.Screen
        name="Reports"
        component={ReportsScreen}
        options={{ title: t("reports.screenTitle") }}
      />
      {canViewClientSms ? (
        <Tab.Screen
          name="ClientSms"
          component={ClientSmsScreen}
          options={{ title: t("sms.screenTitle") }}
        />
      ) : null}
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t("profile.screenTitle") }}
      />
    </Tab.Navigator>
  );
}

// The tabs screen frames each of its own screens and leaves the tab bar at
// full width, so it is passed through; every other screen gets the frame.
function renderMainStackScreen({
  route,
  children,
}: {
  route: { name: string };
  children: React.ReactNode;
}) {
  return route.name === "MainTabs" ? (
    <>{children}</>
  ) : (
    <ResponsiveScreen>{children}</ResponsiveScreen>
  );
}

// The tabs re-render for their own reasons (the user, the theme); not every
// time the stack around them does, which the inline screen below would cause.
const MemoTabNavigator = React.memo(TabNavigator);

// A screen covered by another one stops re-rendering until it is shown again,
// as the tabs already do. One object, so the options are not new each render.
const MAIN_STACK_OPTIONS = {
  headerShown: false,
  freezeOnBlur: true,
  // iOS keeps its own push; Android slides in from the side like it.
  animation: Platform.OS === "android" ? "slide_from_right" : "default",
} as const;

// Memo: its parent re-renders on push, lock and sign-in state it does not
// use, and every such render handed the tabs a new screen function.
const MainNavigator = React.memo(function MainNavigator({
  initialTab,
}: {
  initialTab?: TabRouteName;
}) {
  const regionalCapabilities = useRegionalProductCapabilities();
  // The shop's settings, staff, history and plans are the owner's: for staff
  // these screens do not exist, so no link or push can open them either.
  const { isOwner } = useOrganizationRole();

  return (
    <Stack.Navigator
      screenOptions={MAIN_STACK_OPTIONS}
      screenLayout={renderMainStackScreen}
      // Screens that need the server explain why instead, while it cannot be used.
      UNSTABLE_router={guardServerRoutes}
    >
      <Stack.Screen name="MainTabs">
        {() => <MemoTabNavigator initialRouteName={initialTab} />}
      </Stack.Screen>
      <Stack.Screen name="CustomerDetail" component={CustomerDetailScreen} />
      <Stack.Screen name="AccountSecurity" component={AccountSecurityScreen} />
      <Stack.Screen name="PinChange" component={PinChangeScreen} />
      <Stack.Screen name="DueClients" component={DueClientsScreen} />
      {isOwner ? (
        <>
          <Stack.Screen name="History" component={HistoryScreen} />
          <Stack.Screen name="DeletedClient" component={DeletedClientScreen} />
        </>
      ) : null}
      {regionalCapabilities.clientSmsVisible ? (
        <>
          <Stack.Screen name="ClientSms" component={ClientSmsScreen} />
          <Stack.Screen
            name="ClientSmsHistory"
            component={ClientSmsHistoryScreen}
          />
          {isOwner ? (
            <Stack.Screen name="SmsSettings" component={SmsSettingsScreen} />
          ) : null}
        </>
      ) : null}
      {isOwner ? (
        <Stack.Screen
          name="BlacklistSettings"
          component={BlacklistSettingsScreen}
        />
      ) : null}
      {isOwner && regionalCapabilities.subscriptionVisible ? (
        <Stack.Screen name="Subscription" component={SubscriptionScreen} />
      ) : null}
      {isOwner && regionalCapabilities.paymentHistoryVisible ? (
        <Stack.Screen name="PaymentHistory" component={PaymentHistoryScreen} />
      ) : null}
      <Stack.Screen name="Notifications" component={NotificationsScreen} />
      <Stack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
      />
      <Stack.Screen name="VideoLessons" component={VideoLessonsScreen} />
      <Stack.Screen name="WebApp" component={WebAppScreen} />
    </Stack.Navigator>
  );
});

function AuthNavigator() {
  return (
    <AuthStack.Navigator
      screenOptions={{ headerShown: false }}
      screenLayout={renderResponsiveScreen}
      initialRouteName="Login"
    >
      <AuthStack.Screen name="Login">
        {({ navigation }) => (
          <LoginScreen
            onGoToVerify={(params) =>
              navigation.navigate("PhoneAuthVerify", params)
            }
          />
        )}
      </AuthStack.Screen>
      <AuthStack.Screen name="PhoneAuthVerify">
        {({ route, navigation }) => (
          <PhoneAuthVerifyScreen
            phoneNumber={route.params.phoneNumber}
            maskedPhone={route.params.maskedPhone}
            resendAfterSeconds={route.params.resendAfterSeconds}
            onGoBack={() => navigation.goBack()}
          />
        )}
      </AuthStack.Screen>
    </AuthStack.Navigator>
  );
}

function OrganizationNavigator({
  hasOrganizations,
}: {
  hasOrganizations: boolean;
}) {
  const regionalCapabilities = useRegionalProductCapabilities();

  return (
    <OrganizationStack.Navigator
      screenOptions={{ headerShown: false }}
      screenLayout={renderResponsiveScreen}
      initialRouteName={
        hasOrganizations ? "OrganizationSelect" : "OrganizationSetup"
      }
    >
      <OrganizationStack.Screen
        name="OrganizationSelect"
        component={OrganizationSelectScreen}
      />
      <OrganizationStack.Screen
        name="OrganizationSetup"
        component={OrganizationSetupScreen}
      />
      {regionalCapabilities.subscriptionVisible ? (
        <OrganizationStack.Screen
          name="Subscription"
          component={SubscriptionScreen}
        />
      ) : null}
      {regionalCapabilities.paymentHistoryVisible ? (
        <OrganizationStack.Screen
          name="PaymentHistory"
          component={PaymentHistoryScreen}
        />
      ) : null}
    </OrganizationStack.Navigator>
  );
}

export function AppNavigator() {
  const theme = useTheme();
  const { resolvedScheme } = useThemeContext();
  const {
    user,
    currentOrganization,
    isBootstrapping,
    isOrganizationLoading,
    organizationSelectionReturnTab,
  } = useAuth();
  const { isResolving: isPinResolving, setupRequired, isLocked } = useAppLock();
  const {
    pendingNotificationId,
    pendingNotificationLink,
    hasPendingNotification,
    clearPendingNotification,
  } = usePushNotifications();
  const openNotification = useOpenNotification();
  const appSetup = useAppSetup();
  const [navigationReady, setNavigationReady] = React.useState(false);
  const [unlockedUserId, setUnlockedUserId] = React.useState<number | null>(
    null,
  );
  const userId = user?.id ?? null;
  const currentOrganizationId = currentOrganization?.id ?? null;

  React.useEffect(() => {
    if (userId === null) {
      setUnlockedUserId(null);
      return;
    }

    if (currentOrganizationId !== null && !setupRequired && !isLocked) {
      setUnlockedUserId(userId);
    }
  }, [currentOrganizationId, isLocked, setupRequired, userId]);

  // Signed in from before first launch existed: nothing to ask, so it is
  // simply done, and signing out later does not bring it back.
  const { markCompleted } = appSetup;
  React.useEffect(() => {
    if (userId !== null && appSetup.ready && !appSetup.completed) void markCompleted();
  }, [appSetup.completed, appSetup.ready, markCompleted, userId]);

  const shouldMountMain = shouldMountMainNavigator({
    userId,
    organizationId: currentOrganizationId,
    isLocked,
    setupRequired,
    unlockedUserId,
  });
  const showPinGate = Boolean(user && (setupRequired || isLocked));

  const navTheme = React.useMemo(() => {
    const baseTheme = resolvedScheme === "dark" ? DarkTheme : DefaultTheme;
    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        primary: theme.primary,
        background: theme.background,
        card: theme.surface,
        text: theme.text,
        border: theme.border,
        notification: theme.debtColor,
      },
    };
  }, [resolvedScheme, theme]);

  React.useEffect(() => {
    const mainNavigatorActive = Boolean(
      user && currentOrganization && !setupRequired && !isLocked,
    );
    if (!navigationReady || !mainNavigatorActive || !hasPendingNotification) {
      return;
    }

    void openNotification({
      notificationId: pendingNotificationId,
      link: pendingNotificationLink,
    });
    clearPendingNotification();
  }, [
    clearPendingNotification,
    currentOrganization,
    hasPendingNotification,
    isLocked,
    navigationReady,
    openNotification,
    pendingNotificationId,
    pendingNotificationLink,
    setupRequired,
    user,
  ]);

  if (isBootstrapping || isOrganizationLoading || isPinResolving || !appSetup.ready) {
    return (
      <View
        style={[styles.loader, { backgroundColor: navTheme.colors.background }]}
      >
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  // First launch: the language and the currency, before signing in.
  if (!user && !appSetup.completed) {
    return <FirstLaunchSetup />;
  }

  return (
    <>
      <NavigationContainer
        ref={navigationRef}
        onReady={() => {
          setNavigationReady(true);
          const pending = consumePendingPushNavigation();
          if (pending !== undefined) navigateToPushNotification(pending);
          const deferred = consumeDeferredInternalRoute();
          if (deferred) navigateToInternalRoute(deferred);
        }}
        theme={navTheme}
      >
      <BottomSheetBackHandler />
      {!user ? (
        <AuthNavigator />
      ) : shouldMountMain && currentOrganization ? (
        <>
          <MainNavigator
            initialTab={organizationSelectionReturnTab ?? undefined}
          />
          {/* Quick voice action, over every screen of the shop. */}
          {showPinGate ? null : <AiAssistantFab />}
          {showPinGate ? (
            <View
              pointerEvents="auto"
              style={[
                StyleSheet.absoluteFillObject,
                { backgroundColor: theme.background },
              ]}
            >
              <PinGateScreen />
            </View>
          ) : null}
        </>
      ) : showPinGate ? (
        <PinGateScreen />
      ) : (
        <OrganizationNavigator hasOrganizations={user.hasOrganization === true} />
      )}
      </NavigationContainer>
      <PushInAppBanner />
    </>
  );
}

const styles = StyleSheet.create({
  tabItem: {
    minHeight: ms(49),
    borderRadius: ms(16),
    borderCurve: "continuous",
  },
  tabPill: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: ms(12),
    borderCurve: "continuous",
  },
  tabIcon: {
    width: ms(43),
    height: ms(30),
    alignItems: "center",
    justifyContent: "center",
  },
  loader: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
