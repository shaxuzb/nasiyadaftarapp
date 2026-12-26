import { Appear, PressableScale } from "../components/motion";
import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import React, { useCallback, useMemo, useEffect } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { useBottomSheet } from "../bottom-sheet";
import { useTheme } from "../hooks/useTheme";
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  useTranslation,
} from "../i18n";
import { AdminContactButton } from "../modules/support/components/AdminContactButton";
import {
  useCurrentSubscription,
  useSmsPackages,
  useSubscriptionPlans,
} from "../modules/subscription/hooks/useSubscription";
import { isMonthlyPlan } from "../modules/subscription/utils/planPeriod";
import { getPeriodShareLeft, getSubscriptionPeriod } from "../modules/subscription/utils/subscriptionPeriod";
import { getPlanPurchaseAvailability } from "../modules/subscription/utils/planPurchase";
import { normalizePlanIcon } from "../modules/subscription/utils/planIcon";
import { DiscountSummary } from "../modules/subscription/components/PriceDiscount";
import { SmsPackageRow } from "../modules/subscription/components/SmsPackageRow";
import { PlanPeriodPicker } from "../modules/subscription/components/PlanPeriodPicker";
import type { SmsPackage } from "../modules/subscription/types";
import { radius, spacing, typography } from "../theme";
import type { AppTheme, RootStackParamList } from "../types";
import { ms } from "../theme/scale";

type Navigation = NativeStackNavigationProp<RootStackParamList>;
type PlanIconName = React.ComponentProps<typeof Ionicons>["name"];

function getPlanAccent(code: string, theme: AppTheme) {
  if (code.trim().toUpperCase() === "PREMIUM") return { color: theme.warningColor, soft: theme.warningColor + "14" };
  if (code.trim().toUpperCase() === "STANDARD") return { color: theme.primary, soft: theme.primaryLight };
  return { color: theme.textSecondary, soft: theme.inputBackground };
}

/** Only server-listed features are rendered. Unknown icons use a neutral fallback. */
function serverIcon(raw: string | null): PlanIconName {
  const icon = normalizePlanIcon(raw);
  if (Object.prototype.hasOwnProperty.call(Ionicons.glyphMap, icon)) {
    return icon as PlanIconName;
  }
  return "checkmark-circle-outline";
}

export function SubscriptionScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation<Navigation>();
  const { locale, t } = useTranslation();
  const copy = useMemo(
    () => ({
      currentBadge: t("subscriptionScreen.currentBadge"),
      oneMonth: t("subscriptionScreen.oneMonth"),
      more: t("subscriptionScreen.more"),
      smsSubtitle: t("subscriptionScreen.smsSubtitle"),
      info: t("subscriptionScreen.info"),
    }),
    [t],
  );
  const { openSheet } = useBottomSheet();
  const { user, refreshSubscription } = useAuth();
  const { showToast } = useToast();

  const currentQuery = useCurrentSubscription();
  const plansQuery = useSubscriptionPlans();
  const packagesQuery = useSmsPackages();

  const current = currentQuery.data;
  // When the current plan began and ends. Shown on its own card; a plan with
  // no end (the free one) shows neither.
  const currentPeriod = useMemo(() => getSubscriptionPeriod(current), [current]);
  const periodRange =
    currentPeriod.endAt
      ? [
          currentPeriod.startAt
            ? formatLocalizedDate(currentPeriod.startAt, locale)
            : null,
          formatLocalizedDate(currentPeriod.endAt, locale),
        ]
          .filter(Boolean)
          .join(" — ")
      : null;
  const periodLeft =
    currentPeriod.daysLeft === null
      ? null
      : currentPeriod.ended
        ? t("subscription.periodEnded")
        : currentPeriod.daysLeft === 0
          ? t("subscription.endsToday")
          : t("subscription.daysLeft", { count: currentPeriod.daysLeft });
  const plans = plansQuery.data ?? [];
  const packages = packagesQuery.data ?? [];
  const premiumPlan = plans.find((plan) => plan.code.toUpperCase() === "PREMIUM");
  const currentCode = current?.planCode.toUpperCase() ?? null;
  const legacyCurrent =
    current &&
    currentCode !== "FREE" &&
    !plans.some(
      (plan) => plan.id === current.planId || plan.code.toUpperCase() === currentCode,
    )
      ? current
      : null;
  const isLoading = plansQuery.isPending && !plans.length;

  useEffect(() => {
    // Back from paying in Payme or Click: the plan may have changed. Only
    // while this screen is in front, and once: refreshSubscription already
    // writes the answer into the query cache.
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && navigation.isFocused()) {
        void refreshSubscription();
      }
    });
    return () => listener.remove();
  }, [navigation, refreshSubscription]);

  // A term tapped on the card comes along; without one the sheet starts on
  // one month and the choice is made there.
  const openPlanPayment = (plan: (typeof plans)[number], months?: number) => {
    openSheet("paymentCheckout", {
      productType: "subscription",
      plan,
      ...(months ? { months } : {}),
    });
  };

  const openRenewal = (plan: (typeof plans)[number]) => {
    openSheet("paymentCheckout", { productType: "subscription", plan, renew: true });
  };

  const openPackagePayment = useCallback(
    (item: SmsPackage) => {
      openSheet("paymentCheckout", {
        productType: "sms_package",
        package: item,
      });
    },
    [openSheet],
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => navigation.goBack()}
          style={styles.headerButton}
        >
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </Pressable>

        <View style={styles.headerCopy}>
          <Text style={styles.title}>{t("subscription.screenTitle")}</Text>
        </View>

        <VideoLessonButton code="payment" />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            {t("subscription.availablePlans")}
          </Text>
          <Text style={styles.sectionMeta}>{copy.oneMonth}</Text>
        </View>

        {isLoading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={theme.primary} />
            <Text style={styles.muted}>{t("subscription.loadingPlans")}</Text>
          </View>
        ) : plans.length ? (
          <View style={styles.planList}>
            {legacyCurrent ? (
              <View style={[styles.planCard, styles.legacyCard]}>
                <View style={styles.planTopRow}>
                  <View style={[styles.planIcon, { backgroundColor: theme.primaryLight }]}>
                    <Ionicons name="sparkles-outline" size={24} color={theme.primary} />
                  </View>
                  <View style={styles.planMain}>
                    <View style={styles.planNameRow}>
                      <Text style={styles.planName}>
                        {legacyCurrent.planName || legacyCurrent.planCode}
                      </Text>
                      <View style={styles.currentPill}>
                        <Text style={styles.currentPillText}>{copy.currentBadge}</Text>
                      </View>
                    </View>
                    <Text style={styles.planDescription}>
                      {t("subscription.legacyPlanHint")}
                    </Text>
                  </View>
                </View>
                {!legacyCurrent.canRenew && premiumPlan ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t("subscription.upgradeToPremium")}
                    onPress={() => openPlanPayment(premiumPlan)}
                    style={({ pressed }) => [styles.upgradeButton, pressed && styles.pressed]}
                  >
                    <Ionicons name="diamond-outline" size={17} color="#FFFFFF" />
                    <Text style={styles.upgradeButtonText}>
                      {t("subscription.upgradeToPremium")}
                    </Text>
                  </Pressable>
                ) : null}
                {periodRange ? (
                  <PeriodFooter
                    range={periodRange}
                    left={periodLeft}
                    share={getPeriodShareLeft(currentPeriod)}
                    endingSoon={currentPeriod.endingSoon}
                    theme={theme}
                    styles={styles}
                  />
                ) : null}
              </View>
            ) : null}
            {plans.map((plan, planIndex) => {
              const normalizedCode = plan.code.toUpperCase();
              const isCurrent =
                normalizedCode === current?.planCode.toUpperCase();
              const isPremium = normalizedCode === "PREMIUM";
              const isFree = normalizedCode === "FREE";
              const availability = getPlanPurchaseAvailability(current, plan);
              const selectable = !isFree && !isCurrent && availability.allowed;
              const accent = getPlanAccent(plan.code, theme);

              const visibleFeatures = plan.presentation.features;
              const displayIcon = serverIcon(plan.presentation.icon);
              const displayBadge = plan.presentation.badge;

              return (
                <Appear key={plan.id} order={planIndex}>
                <PressableScale
                  scaleTo={0.985}
                  accessibilityRole="button"
                  accessibilityLabel={plan.name}
                  accessibilityHint={
                    !isCurrent && !availability.allowed
                      ? t("subscription.downgradeBlocked")
                      : undefined
                  }
                  accessibilityState={{
                    selected: isCurrent,
                    disabled: !selectable,
                  }}
                  disabled={!selectable}
                  onPress={() => openPlanPayment(plan)}
                  style={[
                    styles.planCard,
                    // The one to go for stands out.
                    isPremium && selectable && styles.planCardFeatured,
                  ]}
                >
                  <View style={styles.planTopRow}>
                    <View
                      style={[
                        styles.planIcon,
                        { backgroundColor: accent.soft },
                      ]}
                    >
                      <Ionicons
                        name={displayIcon}
                        size={24}
                        color={accent.color}
                      />
                    </View>

                    <View style={styles.planMain}>
                      <View style={styles.planNameRow}>
                        <Text style={styles.planName}>
                          {plan.name}
                        </Text>
                        {isCurrent ? (
                          <View style={styles.currentPill}>
                            <Text style={styles.currentPillText}>{copy.currentBadge}</Text>
                          </View>
                        ) : displayBadge ? (
                          <View style={[styles.recommendedPill, { backgroundColor: theme.primaryFill }]}>
                            <Text style={[styles.recommendedText, { color: "#FFFFFF" }]}>{displayBadge}</Text>
                          </View>
                        ) : null}
                      </View>

                      <Text style={styles.planDescription} numberOfLines={2}>
                        {plan.description}
                      </Text>
                    </View>
                    <View>
                      {!isFree ? (
                        <View style={styles.priceWrap}>
                          <DiscountSummary product={plan} />
                          <Text style={styles.priceAmount}>
                            {formatLocalizedCurrency(plan.price, locale)}
                            {/* Part of the same line of text, in small print:
                                it says what the price is for without taking a
                                line of its own. */}
                            {isMonthlyPlan(plan.durationDays) ? (
                              <Text style={styles.pricePeriod}>
                                {" "}
                                {t("subscription.pricePerMonth")}
                              </Text>
                            ) : null}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    {/* {!isCurrent && !isFree ? (
                      <Ionicons
                        name="chevron-forward"
                        size={20}
                        color={theme.textMuted}
                      />
                    ) : null} */}
                  </View>

                  <View style={styles.featureChips}>
                    {visibleFeatures.map((feature, index) => (
                      <FeatureChip
                        key={`${feature.key}-${index}`}
                        icon={serverIcon(feature.icon)}
                        text={feature.text}
                        theme={theme}
                        styles={styles}
                      />
                    ))}
                    {/* {isFree ? (
                      <View style={styles.moreChip}>
                        <Text style={styles.moreChipText}>{copy.more}</Text>
                      </View>
                    ) : null} */}
                  </View>

                  {/* The whole card is the button; this says what a tap does.
                      With several terms, the terms themselves are tapped. */}
                  {selectable && plan.periods.length <= 1 ? (
                    <View style={styles.upgradeButton}>
                      <Text style={styles.upgradeButtonText}>
                        {t(isPremium ? "subscription.upgradeToPremium" : "subscription.purchasePlan")}
                      </Text>
                    </View>
                  ) : null}

                  {selectable && plan.periods.length > 1 ? (
                    <PlanPeriodPicker
                      periods={plan.periods}
                      value={null}
                      onChange={(months) => openPlanPayment(plan, months)}
                    />
                  ) : null}

                  {isCurrent && current?.canRenew ? (
                    <View style={styles.renewBlock}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("subscription.renewPlan")}
                        accessibilityHint={t("subscription.renewHint")}
                        onPress={() => openRenewal(plan)}
                        style={({ pressed }) => [styles.renewButton, pressed && styles.pressed]}
                      >
                        <Ionicons name="refresh-outline" size={18} color={theme.text} />
                        <Text style={styles.renewText}>{t("subscription.renewPlan")}</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {/* The card's last line: how long this plan has left. A
                      status, not a feature, so it sits apart from the chips. */}
                  {isCurrent && periodRange ? (
                    <PeriodFooter
                      range={periodRange}
                      left={periodLeft}
                      share={getPeriodShareLeft(currentPeriod)}
                      endingSoon={currentPeriod.endingSoon}
                      theme={theme}
                      styles={styles}
                    />
                  ) : null}
                </PressableScale>
                </Appear>
              );
            })}
          </View>
        ) : (
          <View style={styles.loadingCard}>
            <Text style={styles.muted}>{t("subscription.plansNotFound")}</Text>
          </View>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>{t("subscription.packages")}</Text>
          <Text style={styles.sectionMeta}>{copy.smsSubtitle}</Text>
        </View>

        {packagesQuery.isPending && !packages.length ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator color={theme.primary} />
            <Text style={styles.muted}>{t("subscription.quotaLoading")}</Text>
          </View>
        ) : packages.length ? (
          <View style={styles.packageGrid}>
            {packages.map((item) => (
              <SmsPackageRow
                key={item.id}
                item={item}
                onPress={openPackagePayment}
              />
            ))}
          </View>
        ) : (
          <View style={styles.loadingCard}>
            <Text style={styles.muted}>
              {t("subscription.packageNotFound")}
            </Text>
          </View>
        )}

        <View style={styles.infoBox}>
          <Ionicons
            name="information-circle-outline"
            size={21}
            color={theme.primary}
          />
          <Text style={styles.infoText}>{copy.info}</Text>
        </View>

        <AdminContactButton variant="card" />
      </ScrollView>
    </SafeAreaView>
  );
}

// The card's last line: when the plan began and ends, and how long is left.
// A status, not a feature, so it sits apart from the chips.
function PeriodFooter({
  range,
  left,
  share,
  endingSoon,
  theme,
  styles,
}: {
  range: string;
  left: string | null;
  /** How much of the term is left, 0–100. */
  share: number | null;
  endingSoon: boolean;
  theme: AppTheme;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.periodBlock}>
    {share !== null ? (
      <View style={styles.periodTrack}>
        <View
          style={[
            styles.periodBar,
            { width: `${share}%` },
            endingSoon && { backgroundColor: theme.warningColor },
          ]}
        />
      </View>
    ) : null}
    <View style={styles.periodFooter}>
      <View style={styles.periodDates}>
        <Ionicons name="calendar-outline" size={15} color={theme.textMuted} />
        <Text style={styles.periodText} numberOfLines={1}>
          {range}
        </Text>
      </View>
      {left ? (
        <View style={[styles.daysPill, endingSoon && styles.daysPillWarning]}>
          <Text
            style={[styles.daysPillText, endingSoon && styles.daysPillTextWarning]}
            numberOfLines={1}
          >
            {left}
          </Text>
        </View>
      ) : null}
    </View>
    </View>
  );
}

// Only capabilities a plan includes reach a card, so a chip is always a
// positive statement. Restore the muted variant here if a card ever needs to
// show what a plan leaves out again.
function FeatureChip({
  icon,
  iconColor,
  text,
  theme,
  styles,
}: {
  icon: PlanIconName;
  /** Only where the icon stands for a brand; otherwise it follows the text. */
  iconColor?: string;
  text: string;
  theme: AppTheme;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View
      style={styles.featureChip}
    >
      {/* The icon says what the capability is. Every chip on a card is
          something the plan includes, so a tick in front of each one only
          repeated itself. */}
      <Ionicons
        name={icon}
        size={19}
        color={iconColor ?? theme.paymentColor}
      />
      <Text style={styles.featureChipText} numberOfLines={2}>
        {text}
      </Text>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: theme.background,
    },
    header: {
      minHeight: ms(58),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: spacing.md,
      paddingVertical: ms(7),
    },
    headerButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.md,
      backgroundColor: theme.surface,
    },
    headerCopy: {
      flex: 1,
      gap: ms(2),
    },
    title: {
      ...typography.headingLarge,
      fontWeight: "800",
      color: theme.text,
    },
    content: {
      paddingHorizontal: spacing.md,
      paddingBottom: spacing.xl,
      gap: ms(12),
    },
    sectionHeader: {
      minHeight: ms(28),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: ms(2),
    },
    sectionTitle: {
      ...typography.headingSmall,
      color: theme.text,
      fontWeight: "800",
    },
    sectionMeta: {
      ...typography.bodySmall,
      color: theme.textMuted,
    },
    planList: {
      gap: ms(9),
    },
    planCard: {
      padding: ms(14),
      gap: ms(12),
      borderRadius: ms(20),
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    planCardFeatured: { borderWidth: 2, borderColor: theme.primaryFill },
    planTopRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
    },
    planIcon: {
      width: ms(41),
      height: ms(41),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
    },
    planMain: {
      minWidth: 0,
      flex: 1,
      gap: ms(3),
    },
    planNameRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: ms(6),
    },
    planName: {
      ...typography.headingMedium,
      color: theme.text,
      fontWeight: "800",
    },
    planDescription: {
      ...typography.bodyMedium,
      color: theme.textSecondary,
      lineHeight: ms(19),
    },
    periodFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    periodBlock: { gap: ms(9) },
    periodTrack: { height: 7, overflow: "hidden", borderRadius: ms(4), backgroundColor: theme.inputBackground },
    periodBar: { height: 7, borderRadius: ms(4), backgroundColor: theme.primaryFill },
    periodDates: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: ms(6),
    },
    periodText: {
      flexShrink: 1,
      ...typography.caption,
      color: theme.textSecondary,
      fontWeight: "600",
    },
    daysPill: {
      flexShrink: 0,
      paddingHorizontal: ms(8),
      paddingVertical: ms(3),
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    daysPillWarning: { backgroundColor: `${theme.warningColor}18` },
    daysPillText: {
      ...typography.caption,
      color: theme.primary,
      fontWeight: "800",
    },
    daysPillTextWarning: { color: theme.warningColor },
    renewBlock: { gap: ms(4) },
    renewButton: {
      minHeight: ms(43),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
      paddingHorizontal: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: theme.inputBackground,
    },
    renewText: {
      ...typography.label,
      fontSize: ms(15),
      lineHeight: ms(20),
      color: theme.text,
      fontWeight: "800",
    },
    legacyCard: {
      borderColor: theme.primary,
    },
    upgradeButton: {
      minHeight: ms(47),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
      paddingHorizontal: spacing.sm,
      borderRadius: ms(16),
      backgroundColor: theme.primaryFill,
    },
    upgradeButtonText: {
      ...typography.label,
      fontSize: ms(16),
      lineHeight: ms(21),
      color: "#FFFFFF",
      fontWeight: "800",
    },
    currentPill: {
      paddingHorizontal: ms(7),
      paddingVertical: ms(3),
      borderRadius: radius.full,
      backgroundColor: theme.primaryLight,
    },
    currentPillText: {
      fontSize: ms(12),
      lineHeight: ms(16),
      color: theme.primary,
      fontWeight: "800",
    },
    recommendedPill: {
      paddingHorizontal: ms(7),
      paddingVertical: ms(3),
      borderRadius: radius.full,
    },
    recommendedText: {
      fontSize: ms(12),
      lineHeight: ms(16),
      fontWeight: "800",
    },
    priceWrap: {
      flexShrink: 0,
      alignItems: "flex-end",
      gap: ms(1),
    },
    priceAmount: {
      ...typography.headingSmall,
      color: theme.text,
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    pricePeriod: {
      ...typography.caption,
      color: theme.textMuted,
      fontWeight: "600",
    },
    // One below the other: read as a list, not searched through.
    featureChips: {
      gap: ms(8),
    },
    featureChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
    },
    featureChipText: {
      // Shrinks before the icon does when a long name meets a narrow card.
      flexShrink: 1,
      fontSize: ms(15),
      lineHeight: ms(20),
      color: theme.text,
    },
    moreChip: {
      minHeight: ms(28),
      justifyContent: "center",
      paddingHorizontal: ms(9),
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    moreChipText: {
      ...typography.caption,
      color: theme.textMuted,
      fontWeight: "700",
    },
    // One package per row: with a discount there is an old price, a price and
    // a badge to show, which half a row could not hold.
    packageGrid: { gap: ms(9) },
    infoBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(8),
      padding: ms(11),
      borderRadius: radius.lg,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.tabBarBorder,
    },
    infoText: {
      flex: 1,
      ...typography.bodySmall,
      color: theme.textSecondary,
      lineHeight: ms(20),
    },
    loadingCard: {
      minHeight: ms(74),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(8),
      borderRadius: radius.lg,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.tabBarBorder,
    },
    muted: {
      ...typography.bodySmall,
      color: theme.textMuted,
    },
    pressed: {
      opacity: 0.72,
    },
  });
