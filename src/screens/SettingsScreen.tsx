import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import { useOrganizationAccess } from "../modules/organization/hooks/useOrganizationAccess";
import { ReadOnlyBanner } from "../modules/organization/components/ReadOnlyBanner";
import { useOrganizationRole } from "../modules/organization/hooks/useOrganizationRole";
import { useStaffInfo } from "../modules/organization/components/StaffBadge";
import { leaveOrganization } from "../services/organizationsApi";
import { getOrganizationNameError } from "../modules/organization/utils/organizationNameError";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { Appear, PressableScale } from "../components/motion";
import { useAccountSecurity } from "../modules/account/context/AccountSecurityContext";
import { hasVerifiedPhone } from "../modules/account/utils/accountStatus";
import { useAuth } from "../context/AuthContext";
import { useConfirmDialog } from "../context/ConfirmDialogContext";
import { ThemeMode, useThemeContext } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { useTheme } from "../hooks/useTheme";
import { radius, spacing, typography } from "../theme";
import { AppTheme, RootStackParamList } from "../types";
import { useCurrentSubscription } from "../modules/subscription/hooks/useSubscription";
import { SubscriptionUpgradeModal } from "../modules/subscription/components/SubscriptionUpgradeModal";
import {
  useAppLinks,
  useLinkOpener,
} from "../modules/support/hooks/useAppLinks";
import {
  getAppLinkIcon,
  getAppLinkTitle,
} from "../modules/support/utils/appLinkPresentation";
import { getClientSmsCapabilities } from "../modules/client-sms/utils/smsPermissions";
import { useAiAvailability } from "../modules/ai-assistant/backend/useAiAvailability";
import { AiMark } from "../modules/ai-assistant/components/AiVisuals";
import { canChangeAppIcon, useAppIcon } from "../modules/app-icon/appIconStore";
import { useAdminContact } from "../modules/support/hooks/useAdminContact";
import { getHeaderAppLinks } from "../modules/support/utils/appLinks";
import {
  isPaidPlanCode,
  normalizePlanCode,
  type SubscriptionUpgradeReason,
} from "../modules/subscription/utils/upgradeOptions";
import { getPeriodShareLeft, getSubscriptionPeriod } from "../modules/subscription/utils/subscriptionPeriod";
import { useOrganizationProfileUpdate } from "../modules/organization/hooks/useOrganizationProfileUpdate";
import type { UpdateCurrentOrganizationRequest } from "../modules/organization/types";
import { useBottomSheet } from "../bottom-sheet";
import {
  formatLocalizedDate,
  getLocalizedApiErrorMessage,
  useTranslation,
} from "../i18n";
import type { TranslateKey } from "../i18n";
import { usePushNotifications } from "../modules/push/hooks/usePushNotifications";
import { useRegionalProductCapabilities } from "../hooks/useRegionalProductCapabilities";
import { flagOf } from "../modules/phone/utils/phoneNumber";
import { getSetupLanguage } from "../modules/setup/data/setupOptions";
import { withUnsentWarning } from "../modules/offline/utils/unsentWarning";
import { useNamedCurrencies } from "../modules/currency/hooks/useCurrencies";
import { useOrganizationCurrencyCode } from "../modules/currency/hooks/useMoney";
import { ms } from "../theme/scale";
import { WEB_APP_HOST } from "../modules/web-app/webApp";

type IconName = React.ComponentProps<typeof Ionicons>["name"];
type Navigation = NativeStackNavigationProp<RootStackParamList>;


/** The buttons on the dark shop card. */
const HERO_TINT = "rgba(255, 255, 255, 0.12)";

const THEME_OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  labelKey: TranslateKey;
  icon: IconName;
}> = [
  {
    mode: "system",
    labelKey: "profile.themeSystem",
    icon: "phone-portrait-outline",
  },
  { mode: "light", labelKey: "profile.themeLight", icon: "sunny-outline" },
  { mode: "dark", labelKey: "profile.themeDark", icon: "moon-outline" },
];

/**
 * One stylesheet per theme, shared by the screen and every row: each row
 * used to build the whole sheet again on every render.
 */
const stylesCache = new WeakMap<AppTheme, ReturnType<typeof createStyles>>();
function stylesFor(theme: AppTheme) {
  let styles = stylesCache.get(theme);
  if (!styles) {
    styles = createStyles(theme);
    stylesCache.set(theme, styles);
  }
  return styles;
}

interface SectionTitleProps {
  title: string;
}

function SectionTitle({ title }: SectionTitleProps) {
  const theme = useTheme();
  const styles = stylesFor(theme);

  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

interface ProfileMenuRowProps {
  icon: IconName;
  /** In the icon's place, when the row is better told by a picture: the
   * flag of the language in use. */
  leading?: React.ReactNode;
  title: string;
  /** Read out only; the row itself stays one line. */
  description?: string;
  /** The setting's current value, at the end of the row: "UZS". */
  value?: string;
  onPress: () => void;
  loading?: boolean;
  badge?: string;
  danger?: boolean;
}

/** One line: what it is, its value now, and where it leads. */
function ProfileMenuRow({
  icon,
  title,
  description,
  value,
  onPress,
  loading = false,
  badge,
  leading,
  danger = false,
}: ProfileMenuRowProps) {
  const theme = useTheme();
  const styles = stylesFor(theme);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, value ?? badge].filter(Boolean).join(", ")}
      accessibilityHint={description}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        pressed && styles.pressed,
        loading && styles.disabled,
      ]}
    >
      <View style={styles.menuIcon}>
        {leading ?? <Ionicons name={icon} size={22} color={danger ? theme.dangerColor : theme.primary} />}
      </View>
      <Text style={[styles.menuTitle, danger && styles.menuTitleDanger]} numberOfLines={2}>
        {title}
      </Text>
      {value ? (
        <Text style={styles.menuValue} numberOfLines={1}>
          {value}
        </Text>
      ) : null}
      {badge ? <Text style={styles.menuBadge}>{badge}</Text> : null}
      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
      )}
    </Pressable>
  );
}

export function SettingsScreen() {
  const theme = useTheme();
  const styles = stylesFor(theme);
  const navigation = useNavigation<Navigation>();
  const { mode, setMode } = useThemeContext();
  const { locale, t } = useTranslation();
  const currentLanguage = getSetupLanguage(locale);
  const { openSheet } = useBottomSheet();
  const appIcon = useAppIcon();
  // The same quick voice action as the floating button.
  const { voice: aiOffered } = useAiAvailability();
  const openAi = useCallback(() => openSheet("voiceEntry", {}), [openSheet]);
  const { user, currentOrganization, logout, openOrganizationSelector, refreshOrganizations } =
    useAuth();
  // Staff see their work and their account here; the shop's settings, its
  // staff, its history and buying plans are the owner's.
  const { isOwner: isShopOwner, isStaff, ownerName } = useOrganizationRole();
  // "Faqat ko'rish": the shop's settings can be looked at nowhere and changed
  // nowhere; the owner's rows that change the shop go, as for staff.
  const { readOnly } = useOrganizationAccess();
  const isOwner = isShopOwner && !readOnly;
  const showStaffInfo = useStaffInfo();
  const { permission: pushPermission } = usePushNotifications();
  const { saveOrganizationProfile } = useOrganizationProfileUpdate();
  const { openPhoneVerification, requireVerifiedPhone } = useAccountSecurity();
  const { confirm } = useConfirmDialog();
  const { showToast } = useToast();
  const appLinks = useAppLinks();
  const { openingKey: openingLinkKey, open: openLink } = useLinkOpener();
  // Instagram and the Telegram channel; the support sheet has the rest.
  const headerLinks = useMemo(() => getHeaderAppLinks(appLinks), [appLinks]);
  const { isOpening: isOpeningAdmin, openAdminContact } = useAdminContact();
  const [upgradeReason, setUpgradeReason] =
    useState<SubscriptionUpgradeReason | null>(null);
  // The plans sheet is built the first time it is asked for, then kept so it
  // can slide away: not on every render of a screen that rarely opens it.
  const upgradeOpened = React.useRef(false);
  if (upgradeReason !== null) upgradeOpened.current = true;
  const subscriptionQuery = useCurrentSubscription();
  const subscription = subscriptionQuery.data ?? user?.subscription;
  const regionalCapabilities = useRegionalProductCapabilities();
  // Where the SMS screen is, its settings are too: the same region rule and
  // the same permission.
  const canOpenSmsSettings =
    isOwner &&
    regionalCapabilities.clientSmsVisible &&
    getClientSmsCapabilities(user?.permissions).canView;
  // The book's currency, changed by whoever may edit the organization.
  const canChangeCurrency =
    isOwner &&
    Boolean(currentOrganization) &&
    (user?.permissions ?? []).includes("ORGANIZATION_UPDATE");
  const organizationCurrencyCode = useOrganizationCurrencyCode();
  const namedCurrencies = useNamedCurrencies();
  const organizationCurrency = namedCurrencies.find((currency) => currency.code === organizationCurrencyCode);
  // "AQSh dollari" under the title; "USD $" at the end, as the value.
  const organizationCurrencyName = organizationCurrency?.displayName ?? organizationCurrencyCode;
  const organizationCurrencySymbol =
    organizationCurrency && organizationCurrency.symbol !== organizationCurrencyCode
      ? organizationCurrency.symbol
      : null;
  const isAdministrator = user?.role === "Administrator" && user?.roleId === 2;
  const showSubscriptionUi =
    isShopOwner && !isAdministrator && regionalCapabilities.subscriptionVisible;
  const showPaymentHistory =
    isShopOwner && !isAdministrator && regionalCapabilities.paymentHistoryVisible;
  const pushPermissionDescription =
    pushPermission === "granted"
      ? t("notifications.permissionGranted")
      : pushPermission === "denied"
        ? t("notifications.permissionDenied")
        : t("notifications.permissionUndetermined");
  const isPaidSubscription = isPaidPlanCode(subscription?.planCode);
  const subscriptionName = subscription
    ? normalizePlanCode(subscription.planCode) === "FREE"
      ? t("subscription.freePlan")
      : normalizePlanCode(subscription.planCode) === "STANDARD"
        ? t("subscription.standardPlan")
        : normalizePlanCode(subscription.planCode) === "PREMIUM"
          ? t("subscription.premiumPlan")
          : subscription.planName
    : null;
  const subscriptionPeriod = useMemo(
    () => getSubscriptionPeriod(subscription),
    [subscription],
  );
  // Only for a plan that ends: the days left, and how much of the term that is.
  const subscriptionLeft =
    subscriptionPeriod.daysLeft === null
      ? null
      : subscriptionPeriod.ended
        ? t("subscription.periodEnded")
        : subscriptionPeriod.daysLeft === 0
          ? t("subscription.endsToday")
          : t("subscription.daysLeft", { count: subscriptionPeriod.daysLeft });
  const subscriptionUntil =
    subscriptionPeriod.endAt && !subscriptionPeriod.ended
      ? t("subscription.validUntil", {
          date: formatLocalizedDate(subscriptionPeriod.endAt, locale),
        })
      : null;
  const subscriptionShare = getPeriodShareLeft(subscriptionPeriod);
  const subscriptionMeta = subscription
    ? [
        subscriptionUntil,
        subscription.sms.totalRemaining === null
          ? t("profile.unlimitedSms")
          : t("profile.smsRemaining", {
              count: subscription.sms.totalRemaining,
            }),
        subscription.unlimitedOrganizations
          ? t("profile.unlimitedOrganizations")
          : t("profile.organizationsCount", {
              count: subscription.maxOrganizations ?? 0,
            }),
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  const phoneVerified = hasVerifiedPhone(user);
  // const organizationStatusLabel = currentOrganization
  //   ? currentOrganization.stateId === 1
  //     ? t("profile.organizationActive")
  //     : currentOrganization.state || t("profile.organizationStatusUnknown")
  //   : t("profile.organizationNotSelected");

  const handleOrganizationSwitch = useCallback(async () => {
    try {
      await openOrganizationSelector();
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(
          error,
          "profile.switchOrganizationError",
          t,
        ),
        "error",
      );
    }
  }, [openOrganizationSelector, showToast, t]);

  const handleOrganizationProfileSave = useCallback(
    async (payload: UpdateCurrentOrganizationRequest) => {
      try {
        await saveOrganizationProfile(payload);
      } catch (error) {
        // A refused name is shown under the name field instead.
        if (!getOrganizationNameError(error)) {
          showToast(
            getLocalizedApiErrorMessage(error, "errors.generic", t),
            "error",
          );
        }
        throw error;
      }
    },
    [saveOrganizationProfile, showToast, t],
  );

  const [leaving, setLeaving] = useState(false);
  const handleLeaveOrganization = useCallback(async () => {
    if (!currentOrganization || leaving) return;
    const accepted = await confirm({
      title: t("staff.leaveConfirmTitle"),
      message: t("staff.leaveConfirmMessage", { shop: currentOrganization.name }),
      confirmText: t("staff.leaveConfirm"),
      variant: "danger",
    });
    if (!accepted) return;
    setLeaving(true);
    try {
      await leaveOrganization(currentOrganization.id);
      showToast(t("staff.leaveSuccess"), "success");
      // The shop is gone from the list: the app moves to the user's own shop,
      // or asks which one when there are several.
      await refreshOrganizations();
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "staff.leaveError", t), "error");
    } finally {
      setLeaving(false);
    }
  }, [confirm, currentOrganization, leaving, refreshOrganizations, showToast, t]);

  const handleOrganizationEdit = useCallback(() => {
    if (!currentOrganization) {
      void handleOrganizationSwitch();
      return;
    }

    openSheet("organizationProfile", {
      organization: currentOrganization,
      onSubmit: handleOrganizationProfileSave,
    });
  }, [
    currentOrganization,
    handleOrganizationProfileSave,
    handleOrganizationSwitch,
    openSheet,
  ]);

  // The bots know the owner by their phone number, so that is confirmed
  // first, as before. Then the sheet says which bot is for what.
  const handleOpenBot = useCallback(() => {
    requireVerifiedPhone(() => openSheet("telegramBots", {}), "telegram");
  }, [openSheet, requireVerifiedPhone]);

  const handleOpenBlacklist = useCallback(() => {
    if (isPaidSubscription) {
      navigation.navigate("BlacklistSettings");
      return;
    }

    setUpgradeReason("blacklist");
  }, [isPaidSubscription, navigation]);

  const handleLogout = useCallback(async () => {
    const accepted = await confirm({
      title: t("profile.logoutTitle"),
      message: withUnsentWarning(t("profile.logoutMessage"), t),
      confirmText: t("profile.logout"),
      cancelText: t("common.cancel"),
      variant: "danger",
    });
    if (!accepted) return;

    try {
      await logout();
      showToast(t("profile.logoutSuccess"), "success");
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, "profile.logoutError", t),
        "error",
      );
    }
  }, [confirm, logout, showToast, t]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.screenTitle}>{t("profile.screenTitle")}</Text>
        <View style={styles.headerActions}>
          <VideoLessonButton code="profile" />
          {headerLinks.map((link) => (
            <Pressable
              key={link.key}
              accessibilityRole="link"
              accessibilityLabel={getAppLinkTitle(link, t)}
              accessibilityState={{
                busy: openingLinkKey === link.key,
                disabled: openingLinkKey !== null,
              }}
              disabled={openingLinkKey !== null}
              onPress={() => void openLink(link)}
              style={({ pressed }) => [
                styles.socialButton,
                pressed && styles.pressed,
              ]}
            >
              {openingLinkKey === link.key ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Ionicons
                  name={getAppLinkIcon(link.key)}
                  size={20}
                  color={theme.primary}
                />
              )}
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Appear style={styles.profileCard}>
          <View style={styles.organizationHeader}>
            <View
              style={styles.organizationAvatar}
              accessibilityLabel={t("profile.organizationAvatarLabel")}
            >
              <Ionicons name="storefront-outline" size={28} color="#FFFFFF" />
            </View>
            <View style={styles.organizationIdentity}>
              <Text style={styles.profileName} numberOfLines={2}>
                {currentOrganization?.name ||
                  t("profile.organizationNotSelected")}
              </Text>
              {user?.fullName ? (
                <Text style={styles.profileOwner} numberOfLines={1}>
                  {user.fullName}
                </Text>
              ) : null}
              {user?.email ? (
                <Text
                  selectable
                  accessibilityLabel={`${t("profile.email")}: ${user.email}`}
                  style={styles.profileOwner}
                  numberOfLines={1}
                >
                  {user.email}
                </Text>
              ) : null}
            </View>
            {isOwner ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("profile.editOrganization")}
                accessibilityHint={t("profile.editOrganizationHint")}
                onPress={handleOrganizationEdit}
                style={({ pressed }) => [
                  styles.organizationEdit,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="create-outline" size={21} color="#FFFFFF" />
              </Pressable>
            ) : null}
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("organization.selectTitle")}
            onPress={() => void handleOrganizationSwitch()}
            style={styles.organizationSwitch}
          >
            <Ionicons name="swap-horizontal-outline" size={20} color="#FFFFFF" />
            <Text style={styles.organizationSwitchText} numberOfLines={1}>
              {t("organization.selectTitle")}
            </Text>
          </PressableScale>
        </Appear>

        <ReadOnlyBanner style={styles.readOnlyBanner} />

        {showSubscriptionUi && subscription ? (
          <Appear order={1}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={t("profile.planLimits")}
              onPress={() => navigation.navigate("Subscription")}
              scaleTo={0.985}
              style={styles.profilePlanRow}
            >
              <View style={styles.profilePlanCopy}>
                <View style={styles.profilePlanTop}>
                  <Text style={styles.profilePlanName} numberOfLines={1}>
                    {subscriptionName}
                  </Text>
                  {subscriptionLeft ? (
                    <Text
                      style={[
                        styles.profilePlanLeft,
                        subscriptionPeriod.endingSoon && { color: theme.warningColor },
                      ]}
                      numberOfLines={1}
                    >
                      {subscriptionLeft}
                    </Text>
                  ) : null}
                </View>
                {subscriptionShare !== null ? (
                  <View style={styles.planTrack}>
                    <View
                      style={[
                        styles.planBar,
                        { width: `${subscriptionShare}%` },
                        subscriptionPeriod.endingSoon && { backgroundColor: theme.warningColor },
                      ]}
                    />
                  </View>
                ) : null}
                <Text style={styles.profilePlanMeta} numberOfLines={2}>
                  {subscriptionMeta}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </PressableScale>
          </Appear>
        ) : null}

        {aiOffered ? (
          <Appear order={2} style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("ai.sheet.title")}
              accessibilityHint={t("profile.aiHint")}
              onPress={openAi}
              style={({ pressed }) => [styles.aiRow, pressed && styles.pressed]}
            >
              <AiMark size={44} />
              <View style={styles.aiCopy}>
                <Text style={styles.aiTitle}>{t("ai.sheet.title")}</Text>
                <Text style={styles.aiHint} numberOfLines={2}>{t("profile.aiHint")}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>
          </Appear>
        ) : null}

        {/* Many do not know the book opens on a computer too. */}
        <Appear order={2} style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("webApp.rowTitle")}
            accessibilityHint={WEB_APP_HOST}
            onPress={() => navigation.navigate("WebApp")}
            style={({ pressed }) => [styles.aiRow, pressed && styles.pressed]}
          >
            <View style={styles.webIcon}>
              <Ionicons name="laptop-outline" size={23} color={theme.primary} />
            </View>
            <View style={styles.aiCopy}>
              <Text style={styles.aiTitle} numberOfLines={2}>{t("webApp.rowTitle")}</Text>
              <Text style={styles.aiHint} numberOfLines={1}>{WEB_APP_HOST}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        </Appear>

        <Appear order={3} style={styles.group}>
        <SectionTitle title={t("profile.organizationSection")} />
        <View style={styles.card}>
          {isStaff ? (
            <>
              <ProfileMenuRow
                icon="person-outline"
                title={t("staff.roleRowTitle")}
                value={ownerName ?? undefined}
                onPress={showStaffInfo}
              />
              <ProfileMenuRow
                icon="exit-outline"
                danger
                title={t("staff.leaveTitle")}
                onPress={() => void handleLeaveOrganization()}
                loading={leaving}
              />
            </>
          ) : null}
          {isShopOwner ? (
            <ProfileMenuRow
              icon="people-outline"
              title={t("staff.title")}
              onPress={() => openSheet("staff", {})}
            />
          ) : null}
          {canChangeCurrency ? (
            <ProfileMenuRow
              icon="cash-outline"
              title={t("currency.rowTitle")}
              description={organizationCurrencyName}
              value={[organizationCurrencyCode, organizationCurrencySymbol].filter(Boolean).join(" ")}
              onPress={() => openSheet("organizationCurrency", {})}
            />
          ) : null}
          {canOpenSmsSettings ? (
            <ProfileMenuRow
              icon="chatbubble-ellipses-outline"
              title={t("smsSettings.title")}
              onPress={() => navigation.navigate("SmsSettings")}
            />
          ) : null}
          {isOwner && (isPaidSubscription || regionalCapabilities.upgradePromptsVisible) ? (
            <ProfileMenuRow
              icon="ban-outline"
              title={t("profile.blacklistSettings")}
              onPress={handleOpenBlacklist}
              badge={
                isPaidSubscription ? undefined : t("subscription.premiumPlan")
              }
            />
          ) : null}
        </View>
        </Appear>

        <Appear order={4} style={styles.group}>
        <SectionTitle title={t("profile.accountSection")} />
        <View style={styles.card}>
          <ProfileMenuRow
            icon="call-outline"
            title={t("profile.phone")}
            description={
              user?.phoneNumber
                ? t("profile.changePhone")
                : t("profile.linkPhone")
            }
            value={user?.phoneNumber || t("profile.notLinked")}
            onPress={() => openPhoneVerification()}
          />
          <ProfileMenuRow
            icon="shield-checkmark-outline"
            title={t("profile.security")}
            onPress={() => navigation.navigate("AccountSecurity")}
          />
          <ProfileMenuRow
            icon="notifications-outline"
            title={t("notifications.permissionTitle")}
            value={pushPermissionDescription}
            onPress={() => navigation.navigate("NotificationSettings")}
          />
          {showPaymentHistory ? (
            <ProfileMenuRow
              icon="receipt-outline"
              title={t("profile.paymentHistory")}
              onPress={() => navigation.navigate("PaymentHistory")}
            />
          ) : null}
        </View>
        </Appear>

        <Appear order={5} style={styles.group}>
        <SectionTitle title={t("profile.appSection")} />
        <View style={[styles.card, styles.appearanceCard]}>
          <ProfileMenuRow
            icon="globe-outline"
            title={t("auth.language")}
            value={currentLanguage.nativeName}
            leading={
              <Text style={styles.languageFlag}>{flagOf(currentLanguage.flag)}</Text>
            }
            onPress={() => openSheet("language", {})}
          />
          {canChangeAppIcon ? (
            <ProfileMenuRow
              icon="color-palette-outline"
              title={t("appIcon.title")}
              value={t(`appIcon.names.${appIcon.id}` as TranslateKey)}
              leading={<Image source={appIcon.image} style={styles.appIcon} />}
              onPress={() => openSheet("appIcon", {})}
            />
          ) : null}
          <View
            style={styles.themeSelector}
            accessibilityRole="radiogroup"
            accessibilityLabel={t("profile.appearanceSection")}
          >
            {THEME_OPTIONS.map((option) => {
              const active = mode === option.mode;
              return (
                <Pressable
                  key={option.mode}
                  accessibilityRole="button"
                  accessibilityLabel={t("profile.themeAccessibility", {
                    theme: t(option.labelKey),
                  })}
                  accessibilityState={{ selected: active }}
                  onPress={() => setMode(option.mode)}
                  style={({ pressed }) => [
                    styles.themeOption,
                    active && styles.themeOptionActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={18}
                    color={active ? "#FFFFFF" : theme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.themeOptionText,
                      active && styles.themeOptionTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    {t(option.labelKey)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        </Appear>

        <Appear order={6} style={styles.group}>
        <SectionTitle title={t("profile.helpSection")} />
        <View style={styles.card}>
          <ProfileMenuRow
            icon="headset-outline"
            title={t("profile.supportRowTitle")}
            // One person to write to, so the row goes straight there.
            onPress={() => void openAdminContact()}
            loading={isOpeningAdmin}
          />
          <ProfileMenuRow
            icon="school-outline"
            title={t("videoLessons.profileRowTitle")}
            onPress={() => navigation.navigate("VideoLessons")}
          />
          <ProfileMenuRow
            icon="send-outline"
            title={t("profile.telegramBot")}
            value={phoneVerified ? undefined : t("profile.verifyPhoneFirst")}
            onPress={handleOpenBot}
          />
          <ProfileMenuRow
            icon="document-text-outline"
            title={t("profile.legalRowTitle")}
            onPress={() => openSheet("legal", {})}
          />
        </View>
        </Appear>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("profile.logout")}
          onPress={() => {
            void handleLogout();
          }}
          style={({ pressed }) => [
            styles.logoutButton,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name="log-out-outline"
            size={22}
            color={theme.dangerColor}
          />
          <Text style={styles.logoutText}>{t("profile.logout")}</Text>
        </Pressable>
      </ScrollView>
      {regionalCapabilities.upgradePromptsVisible && upgradeOpened.current ? (
        <SubscriptionUpgradeModal
          visible={upgradeReason !== null}
          reason={upgradeReason ?? "telegram"}
          subscription={subscription}
          onClose={() => setUpgradeReason(null)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    readOnlyBanner: { marginHorizontal: 0, marginTop: ms(7) },
    safe: { flex: 1, backgroundColor: theme.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xs,
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.xs,
    },
    socialButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.surface,
    },
    screenTitle: { ...typography.displayMedium, fontSize: ms(28), fontWeight: "800", color: theme.text },
    content: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.xl,
      gap: ms(11),
    },
    profileCard: {
      padding: ms(16),
      gap: ms(14),
      borderRadius: ms(24),
      borderCurve: "continuous",
      backgroundColor: theme.hero,
    },
    organizationHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(12),
    },
    organizationAvatar: {
      width: ms(53),
      height: ms(53),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(18),
      borderCurve: "continuous",
      backgroundColor: HERO_TINT,
    },
    organizationIdentity: { minWidth: 0, flex: 1, gap: ms(2) },
    profileName: { ...typography.headingLarge, fontSize: ms(20), lineHeight: ms(26), fontWeight: "800", color: "#FFFFFF" },
    profileOwner: { ...typography.bodyMedium, fontSize: ms(15), lineHeight: ms(20), color: theme.heroText },
    organizationEdit: {
      width: ms(41),
      height: ms(41),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.md,
      backgroundColor: HERO_TINT,
    },
    organizationSwitch: {
      minHeight: ms(43),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(7),
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
      borderCurve: "continuous",
      backgroundColor: HERO_TINT,
    },
    organizationSwitchText: { flexShrink: 1, color: "#FFFFFF", fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
    profilePlanRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingVertical: ms(12),
      paddingLeft: ms(14),
      paddingRight: ms(11),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(20),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    profilePlanCopy: { minWidth: 0, flex: 1, gap: ms(7) },
    profilePlanTop: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: ms(7) },
    profilePlanName: { flexShrink: 1, color: theme.text, fontSize: ms(17), lineHeight: ms(22), fontWeight: "700" },
    profilePlanLeft: { flexShrink: 0, color: theme.paymentColor, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700" },
    planTrack: { height: 7, overflow: "hidden", borderRadius: ms(4), backgroundColor: theme.inputBackground },
    planBar: { height: 7, borderRadius: ms(4), backgroundColor: theme.primaryFill },
    profilePlanMeta: { ...typography.bodyMedium, color: theme.textSecondary },
    aiRow: {
      minHeight: ms(65),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingVertical: ms(9),
      paddingLeft: ms(12),
      paddingRight: ms(11),
    },
    aiCopy: { flex: 1, minWidth: 0, gap: ms(2) },
    aiTitle: { color: theme.text, fontSize: ms(16), lineHeight: ms(21), fontWeight: "700" },
    aiHint: { ...typography.bodyMedium, color: theme.textSecondary },
    webIcon: {
      width: ms(44),
      height: ms(44),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      borderCurve: "continuous",
      backgroundColor: theme.primaryLight,
    },
    group: { marginTop: ms(9), gap: ms(7) },
    sectionHeader: { paddingHorizontal: ms(4) },
    sectionTitle: { ...typography.label, color: theme.textSecondary, fontWeight: "700" },
    card: {
      overflow: "hidden",
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(20),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    appearanceCard: { paddingBottom: ms(6) },
    // The line sits on top of each row and the card cuts off the first one,
    // so a row need not know which rows around it are shown.
    menuRow: {
      minHeight: ms(50),
      marginTop: -ms(1),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingLeft: ms(12),
      paddingRight: ms(11),
      paddingVertical: ms(7),
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    languageFlag: { fontSize: ms(20), lineHeight: ms(26) },
    appIcon: { width: ms(26), height: ms(26), borderRadius: ms(7) },
    menuIcon: { width: ms(26), alignItems: "center" },
    menuTitle: {
      flexGrow: 1,
      flexShrink: 1,
      minWidth: "36%",
      color: theme.text,
      fontSize: ms(16),
      lineHeight: ms(21),
      fontWeight: "500",
    },
    menuTitleDanger: { color: theme.dangerColor },
    menuValue: { flexShrink: 1, color: theme.textSecondary, fontSize: ms(14), lineHeight: ms(19), textAlign: "right" },
    menuBadge: { color: theme.warningColor, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700" },
    themeSelector: {
      flexDirection: "row",
      gap: ms(4),
      paddingTop: ms(6),
      paddingHorizontal: ms(6),
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    themeOption: {
      minHeight: ms(42),
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
      paddingHorizontal: ms(4),
      borderRadius: ms(14),
      borderCurve: "continuous",
    },
    themeOptionActive: { backgroundColor: theme.primaryFill },
    themeOptionText: { ...typography.label, flexShrink: 1, color: theme.textSecondary, fontWeight: "700", letterSpacing: 0 },
    themeOptionTextActive: { color: "#FFFFFF" },
    logoutButton: {
      minHeight: ms(50),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      marginTop: ms(9),
      paddingHorizontal: ms(12),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(20),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    logoutText: { color: theme.dangerColor, fontSize: ms(16), lineHeight: ms(21), fontWeight: "500" },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.55 },
  });
