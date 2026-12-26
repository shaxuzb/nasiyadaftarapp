import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { useReports } from "../modules/reports/hooks/useReports";
import { useReportDebtors } from "../modules/reports/hooks/useReportDebtors";
import { DebtorRow, useDebtorRowStyles } from "../modules/reports/components/DebtorRow";
import { DebtorTabs } from "../modules/reports/components/DebtorTabs";
import type { Debtor, DebtorType } from "../modules/reports/utils/debtorsPage";
import { SavedDataNotice } from "../modules/offline/components/SavedDataNotice";
import type { ReportsQueryParams, ReportsResponse } from "../modules/reports/types";
import type { AppTheme, RootStackParamList } from "../types";
import { useTheme } from "../hooks/useTheme";
import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import { EmptyState } from "../components/EmptyState";
import { PrimaryButton } from "../components/PrimaryButton";
import { useToast } from "../context/ToastContext";
import {
  getLocalizedApiErrorMessage,
  useTranslation,
  formatLocalizedCurrency,
} from "../i18n";
import { exportClientsReport } from "../modules/reports/services/reportsService";
import { normalizeCurrencyCode } from "../modules/currency/data/currencies";
import { useMoney } from "../modules/currency/hooks/useMoney";
import { requireServer } from "../modules/offline/state/connectionNotice";

import { useBottomSheet } from "../bottom-sheet";
import { AiActionCard } from "../modules/ai-assistant/backend/AiActionCard";
import { useAiAvailability } from "../modules/ai-assistant/backend/useAiAvailability";
import { ms } from "../theme/scale";

type Nav = NativeStackNavigationProp<RootStackParamList>;
// The report's own debtors are shown where the server has no paged list yet, and offline.
const REPORT_PARAMS: ReportsQueryParams = { months: 6, topDebtorsLimit: 50 };

const EMPTY_REPORT: ReportsResponse = {
  totalDebt: 0,
  totalPayment: 0,
  remainingBalance: 0,
  totalClients: 0,
  activeDebtorsCount: 0,
  debtFreeClientsCount: 0,
  totalTransactions: 0,
  paymentEfficiencyPercent: 0,
  currentMonthDebt: 0,
  currentMonthPayment: 0,
  currentMonthBalance: 0,
  topDebtors: [],
  monthlyStatistics: [],
};

export function ReportsScreen() {
  const theme = useTheme();
  const styles = React.useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation<Nav>();
  const { locale, t } = useTranslation();
  const money = useMoney();
  const { showToast } = useToast();

  const [debtorType, setDebtorType] = React.useState<DebtorType>("top");
  const [isExporting, setIsExporting] = React.useState(false);
  const [isPullRefreshing, setIsPullRefreshing] = React.useState(false);
  const {
    report,
    error: dataError,
    isLoading,
    refetch,
  } = useReports(REPORT_PARAMS);
  const data = report ?? EMPTY_REPORT;
  const phoneOnly = report?.computedOnPhone === true;
  const isInitialLoading = isLoading && !report;
  const hasDebt = data.remainingBalance > 0;
  const hasOverpayment = data.remainingBalance < 0;

  const list = useReportDebtors(debtorType, !phoneOnly);
  const { summary, fetchNextPage, refetch: refetchDebtors } = list;
  const overdue = debtorType === "overdue" && !list.unavailable;
  const debtors = React.useMemo<Debtor[]>(
    () =>
      (list.waitingForInternet && debtorType === "top") || list.unavailable
        ? data.topDebtors.map((debtor) => ({ ...debtor, overdueAmount: 0, overdueDays: 0 }))
        : list.debtors,
    [data.topDebtors, debtorType, list.debtors, list.unavailable, list.waitingForInternet],
  );
  const listCurrency = normalizeCurrencyCode(summary?.currency) ?? money.currencyCode;
  const canLoadMore = list.hasNextPage && !list.isFetchingNextPage && !list.isFetchNextPageError;
  const loadMore = React.useCallback(() => {
    if (canLoadMore) void fetchNextPage();
  }, [canLoadMore, fetchNextPage]);

  const openDebtor = React.useCallback((customerId: number) => {
    navigation.navigate("CustomerDetail", { customerId });
  }, [navigation]);

  const { shopAnalysis } = useAiAvailability();
  const { openSheet } = useBottomSheet();
  const openAnalysis = React.useCallback(() => openSheet("debtAnalysis", { target: { kind: "shop" } }), [openSheet]);

  const handleRefresh = React.useCallback(async () => {
    if (isPullRefreshing) return;
    setIsPullRefreshing(true);
    try {
      const [result, listed] = await Promise.all([refetch(), phoneOnly ? null : refetchDebtors()]);
      const error = result.error ?? listed?.error;
      if (error) {
        showToast(getLocalizedApiErrorMessage(error, "reports.loadErrorTitle", t), "error");
      }
    } finally {
      setIsPullRefreshing(false);
    }
  }, [refetch, refetchDebtors, phoneOnly, showToast, t, isPullRefreshing]);

  const handleExport = React.useCallback(async () => {
    if (isExporting) return;
    // The file is made by the server: offline, say why instead of failing.
    if (!requireServer()) return;
    setIsExporting(true);
    try {
      await exportClientsReport(
        t("reports.exportDialogTitle"),
        t("reports.exportFileName"),
      );
      showToast(t("reports.exportReady"), "success");
    } catch (error) {
      showToast(getLocalizedApiErrorMessage(error, "reports.exportError", t), "error");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, showToast, t]);

  const rowStyles = useDebtorRowStyles();
  const lastIndex = debtors.length - 1;
  const renderDebtor = React.useCallback(({ item, index }: { item: Debtor; index: number }) => (
    <DebtorRow
      item={item}
      index={index}
      isLast={index === lastIndex}
      currencyCode={listCurrency}
      mutedColor={theme.textMuted}
      onOpen={openDebtor}
      styles={rowStyles}
    />
  ), [lastIndex, listCurrency, theme.textMuted, openDebtor, rowStyles]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.screenTitle}>{t("reports.screenTitle")}</Text>
        </View>
        <VideoLessonButton code="reports" />
        <Pressable accessibilityRole="button"
          accessibilityLabel={t("reports.exportA11y")}
          accessibilityState={{ disabled: isExporting, busy: isExporting }}
          disabled={isExporting} onPress={() => void handleExport()}
          style={({ pressed }) => [
            styles.headerExportButton, pressed && styles.pressed,
            isExporting && styles.exportDisabled,
          ]}>
          {isExporting
            ? <ActivityIndicator size="small" color={theme.primary} />
            : <Ionicons name="download-outline" size={18} color={theme.primary} />}
          <Text style={styles.exportText}>{t("reports.export")}</Text>
        </Pressable>
      </View>

      <FlatList<Debtor>
        data={isInitialLoading || (dataError && !report) || phoneOnly ? [] : debtors}
        keyExtractor={(item) => String(item.clientId)}
        renderItem={renderDebtor}
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        onEndReached={loadMore}
        onEndReachedThreshold={0.8}
        updateCellsBatchingPeriod={40}
        removeClippedSubviews={Platform.OS === "android"}
        refreshControl={
          <RefreshControl refreshing={isPullRefreshing}
            onRefresh={() => void handleRefresh()}
            colors={[theme.primary]} tintColor={theme.primary} />
        }
        ListHeaderComponent={
          dataError && !report ? (
            <EmptyState iconName="cloud-offline-outline"
              title={t("reports.loadErrorTitle")}
              description={getLocalizedApiErrorMessage(dataError, "reports.loadErrorDescription", t)}
              action={<PrimaryButton label={t("reports.retry")} onPress={() => void handleRefresh()} />} />
          ) : isInitialLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color={theme.primary} />
              <Text style={styles.loadingText}>{t("reports.loading")}</Text>
            </View>
          ) : (
            <View style={styles.listHeader}>
              <SavedDataNotice />
              <View style={[
                styles.heroCard, hasDebt ? styles.heroDebtCard : styles.heroSuccessCard,
              ]}>
                <Text style={[styles.heroLabel, {
                  color: hasDebt ? theme.debtColor : theme.paymentColor,
                }]}>
                  {hasDebt ? t("reports.heroDebt") : hasOverpayment
                    ? t("reports.heroOverpayment") : t("reports.heroNoDebt")}
                </Text>
                <Text selectable numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.68}
                  style={[styles.heroValue, {
                    color: hasDebt ? theme.debtColor : theme.paymentColor,
                  }]}>
                  {money.formatBalance(data.remainingBalance)}
                </Text>
                {!hasDebt ? (
                  <Text style={styles.heroCaption}>
                    {hasOverpayment ? t("reports.heroOverpaymentCaption") : t("reports.heroSettledCaption")}
                  </Text>
                ) : null}
              </View>

              {shopAnalysis && !phoneOnly ? (
                <AiActionCard title={t("ai.analysis.shopOpen")} hint={t("ai.analysis.shopHint")} onPress={openAnalysis} />
              ) : null}

              {/* Server down: the total alone; the debtors come back with it. */}
              {phoneOnly ? null : list.unavailable ? (
                <Text style={styles.sectionTitle}>{t("reports.topDebtors")}</Text>
              ) : (
                <View style={styles.debtorsHeader}>
                  <DebtorTabs value={debtorType} counts={list.counts} onChange={setDebtorType} />
                  {summary && debtors.length ? (
                    <View style={styles.totalLine}>
                      <Text style={styles.totalLabel}>{t(overdue ? "reports.overdueTotal" : "reports.debtorsTotal")}</Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}
                        style={[styles.totalValue, overdue && styles.totalLate]}>
                        {formatLocalizedCurrency(overdue ? summary.totalOverdue : summary.totalDebt, locale, listCurrency)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          )
        }
        ListEmptyComponent={
          isInitialLoading || (dataError && !report) || phoneOnly ? null : list.waitingForInternet ? (
            <View style={styles.emptyState}>
              <Ionicons name="cloud-offline-outline" size={27} color={theme.textMuted} />
              <Text style={styles.emptyTitle}>{t("offline.connection.noInternetTitle")}</Text>
              <Text style={styles.emptyDescription}>{t("reports.debtorsNeedInternet")}</Text>
            </View>
          ) : list.isPending ? (
            <ActivityIndicator style={styles.listLoading} color={theme.primary} />
          ) : list.error ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyDescription}>
                {getLocalizedApiErrorMessage(list.error, "reports.loadErrorDescription", t)}
              </Text>
              <RetryButton label={t("reports.retry")} onPress={refetchDebtors} styles={styles} />
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="checkmark-circle" size={27} color={theme.paymentColor} />
              <Text style={styles.emptyTitle}>{t(overdue ? "reports.overdueEmpty" : "reports.activeDebtorsEmpty")}</Text>
              <Text style={styles.emptyDescription}>{t(overdue ? "reports.overdueEmptyHint" : "reports.allSettled")}</Text>
            </View>
          )
        }
        ListFooterComponent={
          <View style={styles.footer}>
            {list.isFetchingNextPage ? <ActivityIndicator color={theme.primary} />
              : list.isFetchNextPageError ? <RetryButton label={t("reports.retry")} onPress={fetchNextPage} styles={styles} />
              : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function RetryButton({ label, onPress, styles }: {
  label: string; onPress: () => unknown; styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={() => void onPress()}
      style={({ pressed }) => [styles.retry, pressed && styles.pressed]}>
      <Text style={styles.retryText}>{label}</Text>
    </Pressable>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },
  header: { minHeight: ms(61), flexDirection: "row", alignItems: "center",
    gap: ms(11), paddingHorizontal: ms(14), paddingTop: ms(11), paddingBottom: ms(9) },
  headerCopy: { minWidth: 0, flex: 1 },
  screenTitle: { color: theme.text, fontSize: ms(28), lineHeight: ms(39), fontWeight: "800", letterSpacing: -0.8 },
  headerExportButton: { minWidth: ms(71), minHeight: ms(42), flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: ms(6),
    paddingHorizontal: ms(10), borderWidth: 1, borderColor: theme.border,
    borderRadius: ms(14), backgroundColor: theme.surface },
  exportDisabled: { opacity: 0.62 },
  exportText: { color: theme.primary, fontSize: ms(14), lineHeight: ms(19), fontWeight: "800" },
  scroll: { flexGrow: 1, paddingHorizontal: ms(14), paddingTop: ms(7), paddingBottom: ms(25) },
  loadingWrap: { minHeight: ms(324), alignItems: "center", justifyContent: "center", gap: ms(11) },
  loadingText: { color: theme.textSecondary, fontSize: ms(14), lineHeight: ms(20) },
  listHeader: { gap: ms(12), paddingBottom: ms(9) },
  heroCard: { padding: ms(16), gap: ms(4), borderRadius: ms(22), borderCurve: "continuous", borderWidth: 1 },
  heroDebtCard: { backgroundColor: theme.debtBg, borderColor: theme.debtBg },
  heroSuccessCard: { backgroundColor: theme.paymentBg, borderColor: theme.paymentBg },
  heroLabel: { color: theme.textSecondary, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
  heroValue: { color: theme.text, fontSize: ms(32), lineHeight: ms(40),
    fontWeight: "800", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  heroCaption: { color: theme.textSecondary, fontSize: ms(14), lineHeight: ms(19) },
  sectionTitle: { color: theme.text, fontSize: ms(18), lineHeight: ms(23), fontWeight: "800", letterSpacing: -0.25 },
  debtorsHeader: { gap: ms(9) },
  totalLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: ms(10),
    paddingHorizontal: ms(4) },
  totalLabel: { flexShrink: 1, color: theme.textSecondary, fontSize: ms(14), lineHeight: ms(19) },
  totalValue: { flexShrink: 1, color: theme.text, fontSize: ms(16), lineHeight: ms(21), fontWeight: "800",
    fontVariant: ["tabular-nums"] },
  totalLate: { color: theme.dangerColor },
  listLoading: { paddingVertical: ms(48) },
  emptyState: { minHeight: ms(151), backgroundColor: theme.surface, borderWidth: 1,
    borderColor: theme.border, borderRadius: ms(18), alignItems: "center",
    justifyContent: "center", gap: ms(7), padding: ms(18) },
  emptyTitle: { color: theme.text, fontSize: ms(15), fontWeight: "800", textAlign: "center" },
  emptyDescription: { color: theme.textMuted, fontSize: ms(12), textAlign: "center" },
  footer: { minHeight: ms(44), alignItems: "center", justifyContent: "center" },
  retry: { minHeight: ms(44), justifyContent: "center", paddingHorizontal: ms(16) },
  retryText: { color: theme.primary, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700" },
  pressed: { opacity: 0.7 },
});
