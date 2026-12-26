import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTheme } from "../../../hooks/useTheme";
import { radius, spacing, typography } from "../../../theme";
import type { AppTheme } from "../../../types";
import {
  formatLocalizedCurrency,
  type Translate,
  useTranslation,
} from "../../../i18n";
import { useSmsPackages, useSubscriptionPlans } from "../hooks/useSubscription";
import type {
  CurrentSubscription,
  SmsPackage,
  SubscriptionPlan,
} from "../types";
import { isMonthlyPlan } from "../utils/planPeriod";
import {
  getSubscriptionUpgradeOptions,
  isPaidPlanCode,
  normalizePlanCode,
  type PaidPlanCode,
  type SubscriptionUpgradeReason,
} from "../utils/upgradeOptions";
import { DiscountedPriceLine } from "./PriceDiscount";
import { normalizePlanIcon } from "../utils/planIcon";
import { SmsPackageRow } from "./SmsPackageRow";
import { useSheetFrameStyle } from "../../../hooks/useSheetFrameStyle";
import { useDismissOnAppLock } from "../../pin-auth/hooks/useDismissOnAppLock";
import {
  useBottomSheet,
  useBottomSheetBackHandler,
} from "../../../bottom-sheet";
import type { Locale } from "../../../i18n/types";
import { ms } from "../../../theme/scale";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface SubscriptionUpgradeModalProps {
  visible: boolean;
  reason: SubscriptionUpgradeReason;
  subscription?: CurrentSubscription;
  onClose: () => void;
}

function priceLabel(price: number, locale: Locale, freeLabel: string) {
  return price === 0 ? freeLabel : formatLocalizedCurrency(price, locale);
}

interface PlanComparisonRow {
  label: string;
  freeValue?: string;
  selectedValue?: string;
  freeEnabled?: boolean;
  selectedEnabled?: boolean;
}

function localizedPlanName(plan: SubscriptionPlan, _t: Translate) {
  return plan.name;
}

function planIcon(code: string): IconName {
  if (normalizePlanCode(code) === "PREMIUM") return "diamond-outline";
  if (normalizePlanCode(code) === "STANDARD") return "rocket-outline";
  return "storefront-outline";
}

function planLimitValue(
  value: number | null,
  t: Translate,
  unit: "sms" | "organization",
) {
  if (value === null) return t("subscription.unlimited");
  return unit === "sms"
    ? t("subscription.smsCount", { count: value })
    : t("subscription.organizationCount", { count: value });
}

/** Match plan capabilities by their stable server key, not localized text. */
function planComparisonRows(
  freePlan: SubscriptionPlan,
  selectedPlan: SubscriptionPlan,
  t: Translate,
): PlanComparisonRow[] {
  const base = new Map(freePlan.presentation.features.map((item) => [item.key, item]));
  const selected = new Map(selectedPlan.presentation.features.map((item) => [item.key, item]));
  const order = [...new Set([...base.keys(), ...selected.keys()])];
  return order.map((key) => {
    const free = base.get(key);
    const paid = selected.get(key);
    const sameLabel = free?.text === paid?.text;
    const differing = !!free && !!paid && !sameLabel;
    const label = key === "sms" && differing ? t("subscription.featureSmsLimit")
      : key === "organizations" && differing ? t("subscription.featureOrganizations")
      : key === "clients" && differing ? t("subscription.featureClients")
      : (paid?.text ?? free?.text ?? key);
    return differing ? {
      label, freeValue: free.text, selectedValue: paid.text,
    } : {
      label, freeEnabled: !!free, selectedEnabled: !!paid,
    };
  });
}

export function SubscriptionUpgradeModal({
  visible,
  reason,
  subscription,
  onClose,
}: SubscriptionUpgradeModalProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { locale, t } = useTranslation();
  const insets = useSafeAreaInsets();
  const contentBottomInset = Math.max(insets.bottom, spacing.md) + 10;
  const sheet = useRef<BottomSheetModal>(null);
  const sheetFrame = useSheetFrameStyle();
  const presentedRef = useRef(false);
  // Must not stay open on top of the PIN screen. Only while it is open:
  // dismissing a sheet that is not presented leaves the sheet library unable
  // to draw it the next time (see useDismissSheetOnAppLock).
  useDismissOnAppLock(() => {
    if (presentedRef.current) sheet.current?.dismiss();
  });
  const visibleRef = useRef(visible);
  const afterDismissRef = useRef<(() => void) | undefined>(undefined);
  visibleRef.current = visible;
  const { openSheet } = useBottomSheet();
  // Mounted on several screens and hidden until asked for: the catalog loads
  // when the sheet opens, not with every screen that carries it.
  const plansQuery = useSubscriptionPlans({ enabled: visible });
  const packagesQuery = useSmsPackages({ enabled: visible });
  const [showPackageCatalog, setShowPackageCatalog] = useState(false);
  const options = getSubscriptionUpgradeOptions(subscription, reason);
  // With no plans to offer, the package list is the whole sheet: it opens on
  // the list, and there is no step to go back to.
  const packagesOnly = options.showPackages && !options.showPlans;
  const showingPackageCatalog =
    options.showPackages && (showPackageCatalog || packagesOnly);
  const paidPlanCatalog = useMemo(() => {
    const order: Record<PaidPlanCode, number> = {
      STANDARD: 1,
      PREMIUM: 2,
    };
    return [...(plansQuery.data ?? [])]
      .filter((item) => isPaidPlanCode(item.code) && (reason !== "auto-reminder" || normalizePlanCode(item.code) === "PREMIUM"))
      .sort((left, right) => {
        const leftCode = normalizePlanCode(left.code) as PaidPlanCode;
        const rightCode = normalizePlanCode(right.code) as PaidPlanCode;
        return order[leftCode] - order[rightCode];
      });
  }, [plansQuery.data, reason]);
  const [selectedPlanCode, setSelectedPlanCode] =
    useState<PaidPlanCode>("PREMIUM");
  const freePlan = useMemo(
    () =>
      (plansQuery.data ?? []).find(
        (item) => normalizePlanCode(item.code) === "FREE",
      ) ?? null,
    [plansQuery.data],
  );
  const selectedPlan = useMemo(
    () =>
      paidPlanCatalog.find(
        (item) => normalizePlanCode(item.code) === selectedPlanCode,
      ) ?? null,
    [paidPlanCatalog, selectedPlanCode],
  );
  const packages = packagesQuery.data ?? [];

  const closeSheet = useCallback(
    (afterDismiss?: () => void) => {
      if (!presentedRef.current) {
        onClose();
        afterDismiss?.();
        return;
      }
      afterDismissRef.current = afterDismiss;
      sheet.current?.dismiss();
    },
    [onClose],
  );

  const handleDismiss = useCallback(() => {
    presentedRef.current = false;
    const afterDismiss = afterDismissRef.current;
    afterDismissRef.current = undefined;
    onClose();
    afterDismiss?.();
  }, [onClose]);

  useBottomSheetBackHandler(visible, closeSheet);

  useEffect(() => {
    if (!visible) {
      if (presentedRef.current) {
        sheet.current?.dismiss();
      }
      return undefined;
    }

    const frame = requestAnimationFrame(() => {
      if (!visibleRef.current) return;
      presentedRef.current = true;
      sheet.current?.present();
    });
    return () => cancelAnimationFrame(frame);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    setShowPackageCatalog(false);
  }, [reason, visible]);

  useEffect(() => {
    if (!visible || !paidPlanCatalog.length) return;
    const preferred = paidPlanCatalog.some(
      (item) => normalizePlanCode(item.code) === "PREMIUM",
    )
      ? "PREMIUM"
      : "STANDARD";
    setSelectedPlanCode(preferred);
  }, [paidPlanCatalog, visible]);

  const openPlanPayment = useCallback(
    (plan: SubscriptionPlan) => {
      closeSheet(() =>
        openSheet("paymentCheckout", {
          productType: "subscription",
          plan,
        }),
      );
    },
    [closeSheet, openSheet],
  );

  const openPackagePayment = useCallback(
    (item: SmsPackage) => {
      closeSheet(() =>
        openSheet("paymentCheckout", {
          productType: "sms_package",
          package: item,
        }),
      );
    },
    [closeSheet, openSheet],
  );

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        opacity={0.54}
        pressBehavior="close"
      />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={sheet}
      // A centred column on a tablet, like the screen behind it.
      style={sheetFrame}
      index={0}
      enableDynamicSizing={false}
      snapPoints={["100%"]}
      topInset={insets.top}
      // bottomInset={contentBottomInset}
      enablePanDownToClose
      enableOverDrag={false}
      backdropComponent={renderBackdrop}
      onDismiss={handleDismiss}
      stackBehavior="replace"
      backgroundStyle={styles.sheetBackground}
      handleIndicatorStyle={styles.handleIndicator}
    >
      <BottomSheetScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.body]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ paddingBottom: contentBottomInset }}>
          <View style={styles.header}>
            {showingPackageCatalog && !packagesOnly ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.back")}
                onPress={() => setShowPackageCatalog(false)}
                style={styles.backButton}
              >
                <Ionicons
                  name="arrow-back"
                  size={20}
                  color={theme.textSecondary}
                />
              </Pressable>
            ) : null}
            <Text style={styles.title}>
              {showingPackageCatalog
                ? t("subscription.packageSelect")
                : t("subscription.choosePlan")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("subscription.close")}
              onPress={() => closeSheet()}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={21} color={theme.textSecondary} />
            </Pressable>
          </View>
          {options.showPlans && !showingPackageCatalog ? (
            paidPlanCatalog.length && freePlan && selectedPlan ? (
              <View style={styles.plansSection}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.planSelector}
                >
                  {paidPlanCatalog.map((item) => {
                    const code = normalizePlanCode(item.code) as PaidPlanCode;
                    const selected = code === selectedPlanCode;
                    const current =
                      Boolean(subscription) &&
                      code === normalizePlanCode(subscription?.planCode);
                    return (
                      <Pressable
                        key={item.id}
                        accessibilityRole="tab"
                        accessibilityLabel={localizedPlanName(item, t)}
                        accessibilityState={{ selected }}
                        onPress={() => setSelectedPlanCode(code)}
                        style={({ pressed }) => [
                          styles.planTab,
                          selected && styles.planTabSelected,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.planTabText,
                            selected && styles.planTabTextSelected,
                          ]}
                        >
                          {localizedPlanName(item, t)}
                        </Text>
                        {current ? (
                          <Text
                            style={[
                              styles.planTabCaption,
                              selected && styles.planTabCaptionSelected,
                            ]}
                          >
                            {t("subscription.current")}
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </ScrollView>

                <PlanComparisonCard
                  selectedPlan={selectedPlan}
                  selectedIsCurrent={
                    Boolean(subscription) &&
                    normalizePlanCode(selectedPlan.code) ===
                      normalizePlanCode(subscription?.planCode)
                  }
                  price={
                    selectedPlan.price > 0 &&
                    isMonthlyPlan(selectedPlan.durationDays)
                      ? `${formatLocalizedCurrency(selectedPlan.price, locale)} ${t("subscription.pricePerMonth")}`
                      : priceLabel(
                          selectedPlan.price,
                          locale,
                          t("subscription.freePrice"),
                        )
                  }
                  rows={planComparisonRows(freePlan, selectedPlan, t)}
                  planName={localizedPlanName(selectedPlan, t)}
                  recommended={
                    normalizePlanCode(selectedPlan.code) ===
                    options.recommendedPlanCode
                  }
                  actionLabel={t("subscription.purchasePlan")}
                  onPress={() => openPlanPayment(selectedPlan)}
                  loading={false}
                  theme={theme}
                  styles={styles}
                  t={t}
                />
              </View>
            ) : plansQuery.isPending ? (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color={theme.primary} />
                <Text style={styles.loadingText}>
                  {t("subscription.loadingPlans")}
                </Text>
              </View>
            ) : null
          ) : null}

          {options.showPackages ? (
            showingPackageCatalog ? (
              <View style={styles.packagesSection}>
                {packagesQuery.isPending ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color={theme.primary} />
                    <Text style={styles.loadingText}>
                      {t("subscription.quotaLoading")}
                    </Text>
                  </View>
                ) : packages.length ? (
                  <View style={styles.packageList}>
                    {packages.map((item) => (
                      <SmsPackageRow
                        key={item.id}
                        item={item}
                        onPress={openPackagePayment}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.loadingText}>
                    {t("subscription.packageNotFound")}
                  </Text>
                )}
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("subscription.packageCatalog")}
                onPress={() => setShowPackageCatalog(true)}
                style={({ pressed }) => [
                  styles.secondaryAction,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons name="mail-outline" size={21} color={theme.primary} />
                <Text style={styles.secondaryActionText}>
                  {t("subscription.packageCatalog")}
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={18}
                  color={theme.primary}
                />
              </Pressable>
            )
          ) : null}
          {showingPackageCatalog ? (
            <Text style={styles.note}>{t("subscription.packageNote")}</Text>
          ) : null}
          {/* <View style={{ padding: contentBottomInset }}></View> */}
        </View>
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}

function PlanComparisonCard({
  selectedPlan,
  rows,
  planName,
  price,
  selectedIsCurrent,
  recommended,
  actionLabel,
  onPress,
  loading,
  theme,
  styles,
  t,
}: {
  selectedPlan: SubscriptionPlan;
  rows: ReadonlyArray<PlanComparisonRow>;
  planName: string;
  price: string;
  selectedIsCurrent: boolean;
  recommended: boolean;
  actionLabel: string;
  onPress: () => void;
  loading: boolean;
  theme: AppTheme;
  styles: ReturnType<typeof createStyles>;
  t: Translate;
}) {

  return (
    <View
      style={[
        styles.planCard,
        recommended && styles.planCardSelected,
        selectedIsCurrent && styles.planCardCurrent,
      ]}
    >
      <View style={styles.planTop}>
        <View style={styles.planIcon}>
          <Ionicons
            name={(() => { const name = normalizePlanIcon(selectedPlan.presentation.icon); return Object.prototype.hasOwnProperty.call(Ionicons.glyphMap, name) ? name as IconName : "checkmark-circle-outline"; })()}
            size={22}
            color={theme.primary}
          />
        </View>
        <View style={styles.planCopy}>
          <View style={styles.planTitleRow}>
            <Text style={styles.planTitle}>{planName}</Text>
            {selectedPlan.presentation.badge ? (
              <Text style={styles.recommendedLabel}>{selectedPlan.presentation.badge}</Text>
            ) : null}
          </View>
          {selectedPlan.description ? (
            <Text style={styles.planTagline}>{selectedPlan.description}</Text>
          ) : null}
        </View>
      </View>
      <DiscountedPriceLine
        product={selectedPlan}
        priceLabel={price}
        priceStyle={styles.planPrice}
      />
      <View style={styles.comparisonCard}>
        <Text style={styles.comparisonTitle}>
          {t("subscription.comparisonTitle")}
        </Text>
        <View style={styles.comparisonHeader}>
          <Text style={styles.comparisonFeatureHeader} />
          <Text style={styles.comparisonColumn}>
            {t("subscription.freePlan")}
          </Text>
          <Text style={styles.comparisonColumn}>{planName}</Text>
        </View>
        {rows.map((row) => (
          <View key={row.label} style={styles.comparisonRow}>
            <Text style={styles.comparisonLabel}>{row.label}</Text>
            <ComparisonCell
              value={row.freeValue}
              enabled={row.freeEnabled}
              theme={theme}
              styles={styles}
            />
            <ComparisonCell
              value={row.selectedValue}
              enabled={row.selectedEnabled}
              theme={theme}
              styles={styles}
            />
          </View>
        ))}
      </View>
      {selectedIsCurrent ? (
        <View style={styles.currentPlanNotice}>
          <Ionicons
            name="checkmark-circle"
            size={19}
            color={theme.successColor}
          />
          <Text style={styles.currentPlanNoticeText}>
            {t("subscription.current")}
          </Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          accessibilityState={{ disabled: loading, busy: loading }}
          disabled={loading}
          onPress={onPress}
          style={({ pressed }) => [
            styles.planAction,
            pressed && styles.pressed,
            loading && styles.disabled,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <>
              <Text style={styles.planActionText}>{actionLabel}</Text>
              <Ionicons name="arrow-forward" size={17} color="#fff" />
            </>
          )}
        </Pressable>
      )}
    </View>
  );
}

function ComparisonCell({
  value,
  enabled,
  theme,
  styles,
}: {
  value?: string;
  enabled?: boolean;
  theme: AppTheme;
  styles: ReturnType<typeof createStyles>;
}) {
  if (enabled !== undefined) {
    return (
      <View style={styles.comparisonCell}>
        <Ionicons
          name={enabled ? "checkmark-circle" : "close-circle-outline"}
          size={18}
          color={enabled ? theme.primary : theme.textMuted}
        />
      </View>
    );
  }

  return (
    <Text style={styles.comparisonValue} numberOfLines={2}>
      {value}
    </Text>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    sheetBackground: {
      backgroundColor: theme.surface,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderBottomLeftRadius: radius.xl,
      borderBottomRightRadius: radius.xl,
      borderCurve: "continuous",
    },
    handleIndicator: {
      width: ms(36),
      height: 4,
      borderRadius: radius.full,
      backgroundColor: theme.textMuted,
      opacity: 0.5,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      justifyContent: "space-between",
    },
    backButton: {
      width: ms(34),
      height: ms(34),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    closeButton: {
      width: ms(34),
      height: ms(34),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.full,
      backgroundColor: theme.inputBackground,
    },
    title: {
      flex: 1,
      ...typography.headingLarge,
      color: theme.text,
    },
    body: {
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingTop: ms(2),
      paddingBottom: spacing.md,
    },
    planCard: {
      padding: ms(12),
      gap: ms(9),
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surfaceElevated,
    },
    planCardSelected: {
      borderColor: theme.primary,
      backgroundColor: theme.primaryLight,
    },
    planCardCurrent: {
      borderColor: theme.successColor,
    },
    plansSection: { gap: spacing.sm },
    planSelector: {
      gap: spacing.xs,
      paddingHorizontal: ms(2),
      paddingVertical: 0,
    },
    planTab: {
      minWidth: ms(83),
      minHeight: ms(40),
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: ms(11),
      paddingVertical: ms(5),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: radius.md,
      backgroundColor: theme.surfaceElevated,
    },
    planTabSelected: {
      borderColor: theme.primary,
      backgroundColor: theme.primaryFill,
    },
    planTabText: { ...typography.label, color: theme.textSecondary },
    planTabTextSelected: { color: "#fff", fontWeight: "800" },
    planTabCaption: { ...typography.caption, color: theme.textMuted },
    planTabCaptionSelected: { color: "#fff" },
    planTop: { flexDirection: "row", alignItems: "flex-start", gap: ms(9) },
    planTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: spacing.xs,
    },
    planIcon: {
      width: ms(38),
      height: ms(38),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(13),
      backgroundColor: theme.surface,
    },
    planCopy: { minWidth: 0, flex: 1, gap: ms(2) },
    planTitle: { ...typography.headingSmall, color: theme.text },
    planTagline: { ...typography.caption, color: theme.textSecondary },
    recommendedLabel: {
      ...typography.caption,
      color: theme.primary,
      fontWeight: "800",
    },
    planPrice: { ...typography.label, color: theme.primary, fontWeight: "800" },
    comparisonCard: {
      gap: 0,
      borderRadius: radius.md,
      backgroundColor: theme.surface,
      borderWidth: 1,
      borderColor: theme.border,
      overflow: "hidden",
    },
    comparisonTitle: {
      paddingHorizontal: ms(11),
      paddingTop: ms(9),
      paddingBottom: ms(7),
      ...typography.label,
      color: theme.text,
      fontWeight: "800",
    },
    comparisonHeader: {
      minHeight: ms(34),
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: ms(11),
      backgroundColor: theme.inputBackground,
    },
    comparisonFeatureHeader: { flex: 1 },
    comparisonColumn: {
      width: ms(73),
      textAlign: "center",
      ...typography.caption,
      color: theme.textSecondary,
      fontWeight: "800",
    },
    comparisonRow: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: ms(11),
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },
    comparisonLabel: {
      flex: 1,
      paddingVertical: ms(7),
      ...typography.caption,
      color: theme.text,
    },
    comparisonCell: {
      width: ms(73),
      alignItems: "center",
      justifyContent: "center",
    },
    comparisonValue: {
      width: ms(73),
      textAlign: "center",
      ...typography.caption,
      color: theme.textSecondary,
      fontWeight: "700",
    },
    currentPlanNotice: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      borderRadius: radius.md,
      backgroundColor: theme.inputBackground,
    },
    currentPlanNoticeText: {
      ...typography.label,
      color: theme.successColor,
      fontWeight: "800",
    },
    planAction: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      borderRadius: radius.md,
      backgroundColor: theme.primaryFill,
    },
    planActionText: {
      ...typography.labelSmall,
      color: "#fff",
      fontWeight: "800",
    },
    packagesSection: { gap: spacing.sm,paddingTop: spacing.md },
    loadingRow: {
      minHeight: ms(76),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      borderRadius: radius.md,
      backgroundColor: theme.inputBackground,
    },
    loadingText: { ...typography.caption, color: theme.textMuted },
    packageList: { gap: ms(9) },
    secondaryAction: {
      minHeight: ms(50),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      borderWidth: 1.5,
      borderColor: theme.primary,
      borderRadius: radius.lg,
      backgroundColor: theme.surface,
    },
    secondaryActionText: {
      ...typography.label,
      color: theme.primary,
      fontWeight: "800",
    },
    note: {
      marginTop: spacing.md,
      textAlign: "center",
      ...typography.caption,
      color: theme.textMuted,
    },
    pressed: { opacity: 0.72 },
    disabled: { opacity: 0.56 },
  });
