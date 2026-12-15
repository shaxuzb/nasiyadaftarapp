import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { useMoney } from "../../currency/hooks/useMoney";
import { AI_COLORS, AiMark } from "../components/AiVisuals";
import { NoticeStrip } from "../components/NoticeStrip";
import { readableAmounts, type AnalysisText, type DebtMetrics } from "./aiContract";
import { useDebtAnalysis } from "./useDebtAnalysis";

const AGING_KEYS = [
  "ai.analysis.aging.d7",
  "ai.analysis.aging.d30",
  "ai.analysis.aging.d60",
  "ai.analysis.aging.d90",
  "ai.analysis.aging.more",
] as const;
const UNKNOWN = "—";
/** What is shown before "more": enough to act on, short enough to read. */
const SHORT = 2;

/**
 * A customer's or the whole shop's debts: the server's numbers at once, the
 * assistant's words when they are ready. Information, not a verdict: the shop
 * owner decides who gets credit.
 */
export function DebtAnalysisSheet({ props, closeSheet }: SheetRenderProps<"debtAnalysis">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { target } = props;
  const shop = target.kind === "shop";
  const analysis = useDebtAnalysis(target);
  const { metrics, text } = analysis;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <AiMark size={34} />
        <View style={styles.flex}>
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {target.kind === "client" ? target.name : t("ai.analysis.shopTitle")}
          </Text>
          <Text style={styles.subtitle}>{t("ai.analysis.title")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={theme.textSecondary} />
        </Pressable>
      </View>

      <BottomSheetScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        {analysis.loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.primary} />
          </View>
        ) : null}
        {analysis.error ? (
          <NoticeStrip
            text={t(analysis.error)}
            action={
              analysis.error === "ai.analysis.noData"
                ? undefined
                : { label: t("ai.analysis.retry"), onPress: analysis.retry }
            }
          />
        ) : null}

        {metrics ? <Totals metrics={metrics} shop={shop} styles={styles} theme={theme} /> : null}

        {analysis.writing ? (
          <View accessibilityLiveRegion="polite" style={styles.words}>
            <View style={styles.writing}>
              <ActivityIndicator color={theme.primary} />
              <Text style={styles.writingTitle}>{t("ai.analysis.preparing")}</Text>
            </View>
            <Text style={styles.muted}>{t("ai.analysis.preparingHint")}</Text>
          </View>
        ) : null}
        {analysis.textFailed ? (
          <NoticeStrip
            title={t("ai.analysis.failedTitle")}
            text={t("ai.analysis.failedText")}
            action={{ label: t("ai.analysis.retry"), onPress: analysis.retry }}
          />
        ) : null}

        {metrics && shop ? <Aging metrics={metrics} styles={styles} theme={theme} /> : null}
        {metrics ? <Facts metrics={metrics} shop={shop} styles={styles} /> : null}

        {text ? <Words text={text} styles={styles} theme={theme} /> : null}
        {text ? <Text style={styles.disclaimer}>{text.disclaimer || t("ai.analysis.disclaimer")}</Text> : null}
      </BottomSheetScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** The assistant's words, under the numbers they are about. */
function Words({ text, styles, theme }: { text: AnalysisText; styles: Styles; theme: AppTheme }) {
  const { t } = useTranslation();
  const money = useMoney();
  const [all, setAll] = useState(false);
  const say = (line: string) => {
    const read = readableAmounts(line, money.currencyCode, money.format);
    return read.charAt(0).toUpperCase() + read.slice(1);
  };
  const cut = (lines: string[]) => (all ? lines : lines.slice(0, SHORT));
  const more = !all && (text.highlights.length > 0 || text.risks.length > SHORT || text.recommendations.length > SHORT);
  return (
    <>
      {text.recommendations.length ? (
        <View style={styles.advice}>
          <Ionicons name="bulb-outline" size={19} color={AI_COLORS.cyan} />
          <View style={styles.flex}>
            <Text style={styles.adviceTitle}>{t("ai.analysis.advice")}</Text>
            {cut(text.recommendations).map((line, index) => (
              <Text key={index} style={styles.adviceText}>{say(line)}</Text>
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.words}>
        <Text style={styles.summary}>{say(text.summary)}</Text>
        {cut(text.risks).map((line, index) => (
          <View key={`r${index}`} style={styles.point}>
            <Ionicons name="warning-outline" size={18} color={theme.warningColor} />
            <Text style={styles.pointText}>{say(line)}</Text>
          </View>
        ))}
        {/* These mostly repeat the numbers above: only when asked for. */}
        {all
          ? text.highlights.map((line, index) => (
              <View key={`h${index}`} style={styles.point}>
                <Ionicons name="checkmark" size={18} color={theme.paymentColor} />
                <Text style={styles.pointText}>{say(line)}</Text>
              </View>
            ))
          : null}
        {more ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={styles.more}>
            <Text style={styles.moreText}>{t("insight.more")}</Text>
            <Ionicons name="chevron-down" size={16} color={theme.primary} />
          </Pressable>
        ) : null}
      </View>
    </>
  );
}

function Totals({ metrics, shop, styles, theme }: { metrics: DebtMetrics; shop: boolean; styles: Styles; theme: AppTheme }) {
  const { t } = useTranslation();
  const money = useMoney();
  const late = metrics.overdueAmount > 0;
  let line: string | null = null;
  if (!late) line = t("ai.analysis.noOverdue");
  else if (shop && metrics.debtorCount !== null && metrics.overdueDebtorCount !== null)
    line = t("ai.analysis.shopLate", { total: metrics.debtorCount, late: metrics.overdueDebtorCount });
  else if (metrics.maxOverdueDays) line = t("ai.analysis.oldest", { count: metrics.maxOverdueDays });
  return (
    <View style={styles.card}>
      <View style={styles.totals}>
        <View style={styles.flex}>
          <Text style={styles.muted}>{t(shop ? "ai.analysis.shopDebt" : "ai.analysis.totalDebt")}</Text>
          <Text style={styles.total} numberOfLines={1} adjustsFontSizeToFit>
            {money.format(metrics.totalDebt)}
          </Text>
        </View>
        <View style={styles.divider} />
        <View style={styles.flex}>
          <Text style={styles.muted}>{t("ai.analysis.overdue")}</Text>
          <Text style={[styles.total, late && { color: theme.debtColor }]} numberOfLines={1} adjustsFontSizeToFit>
            {money.format(metrics.overdueAmount)}
          </Text>
        </View>
      </View>
      {line ? <Text style={styles.muted}>{line}</Text> : null}
    </View>
  );
}

/** How long the late money has been late; only the spans that hold some. */
function Aging({ metrics, styles, theme }: { metrics: DebtMetrics; styles: Styles; theme: AppTheme }) {
  const { t } = useTranslation();
  const money = useMoney();
  const total = metrics.aging.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{t("ai.analysis.aging.title")}</Text>
      {metrics.aging.map((value, index) =>
        value > 0 ? (
          <View key={AGING_KEYS[index]} style={styles.aging}>
            <View style={styles.agingLine}>
              <Text style={styles.muted}>{t(AGING_KEYS[index])}</Text>
              <Text style={styles.factValue}>{money.format(value)}</Text>
            </View>
            <View style={styles.track}>
              <View
                style={[
                  styles.bar,
                  {
                    width: `${Math.max(3, Math.round((value / total) * 100))}%`,
                    backgroundColor: index >= 3 ? theme.dangerColor : theme.warningColor,
                  },
                ]}
              />
            </View>
          </View>
        ) : null,
      )}
    </View>
  );
}

function Facts({ metrics, shop, styles }: { metrics: DebtMetrics; shop: boolean; styles: Styles }) {
  const { t } = useTranslation();
  const money = useMoney();
  // Not known yet is a dash, never a zero.
  const sum = (value: number | null) => (value === null ? UNKNOWN : money.format(value));
  const { lastPaymentDaysAgo: last, avgDaysToRepay: average, onTimeRepaymentRate: rate } = metrics;
  const paid = { key: "paid", label: t("ai.analysis.paid30"), value: sum(metrics.paidLast30Days) };
  const facts = shop
    ? [{ key: "issued", label: t("ai.analysis.issued30"), value: sum(metrics.issuedLast30Days) }, paid]
    : [
        {
          key: "last",
          label: t("ai.analysis.lastPayment"),
          value: last === null ? UNKNOWN : last < 1 ? t("ai.analysis.today") : t("ai.analysis.daysAgo", { count: last }),
        },
        paid,
        {
          key: "average",
          label: t("ai.analysis.repays"),
          value: average === null ? UNKNOWN : t("ai.analysis.inDays", { count: Math.max(1, Math.round(average)) }),
        },
        {
          key: "onTime",
          label: t("ai.analysis.onTime"),
          value: rate === null ? UNKNOWN : `${Math.round(rate * 100)}%`,
        },
      ];
  if (metrics.advanceBalance > 0)
    facts.push({ key: "advance", label: t("ai.analysis.advance"), value: money.format(metrics.advanceBalance) });
  return (
    <View>
      <View style={styles.facts}>
        {facts.map((fact, index) => (
          <View key={fact.key} style={[styles.fact, index > 0 && styles.factBorder]}>
            <Text style={styles.factLabel}>{fact.label}</Text>
            <Text style={styles.factValue} numberOfLines={1}>{fact.value}</Text>
          </View>
        ))}
      </View>
      {facts.some((fact) => fact.value === UNKNOWN) ? (
        <Text style={styles.unknown}>{t("ai.analysis.unknown")}</Text>
      ) : null}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { flex: 1 },
    flex: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 16, paddingRight: 8, paddingBottom: 6 },
    title: { fontSize: 17, fontWeight: "800", color: theme.text },
    subtitle: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    content: { paddingHorizontal: 16, paddingTop: 6, gap: 12 },
    center: { minHeight: 260, alignItems: "center", justifyContent: "center" },
    words: { padding: 16, borderRadius: 16, gap: 10, backgroundColor: theme.primaryLight },
    writing: { flexDirection: "row", alignItems: "center", gap: 10 },
    writingTitle: { flex: 1, fontSize: 15, fontWeight: "700", color: theme.text },
    summary: { fontSize: 14, lineHeight: 20, color: theme.text },
    point: { flexDirection: "row", gap: 8 },
    pointText: { flex: 1, fontSize: 14, lineHeight: 19, color: theme.text },
    more: { minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
    moreText: { fontSize: 14, fontWeight: "700", color: theme.primary },
    card: {
      padding: 14,
      gap: 10,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    cardTitle: { fontSize: 14, fontWeight: "700", color: theme.text },
    totals: { flexDirection: "row", gap: 14 },
    total: { marginTop: 3, fontSize: 20, fontWeight: "800", color: theme.text, fontVariant: ["tabular-nums"] },
    divider: { width: StyleSheet.hairlineWidth, backgroundColor: theme.border },
    muted: { fontSize: 13, lineHeight: 18, color: theme.textSecondary },
    aging: { gap: 5 },
    agingLine: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
    track: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: theme.inputBackground },
    bar: { height: 8, borderRadius: 4 },
    facts: {
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      overflow: "hidden",
    },
    fact: {
      minHeight: 44,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    factBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
    factLabel: { flexShrink: 1, fontSize: 14, color: theme.textSecondary },
    factValue: { fontSize: 14, fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
    unknown: { marginTop: 8, fontSize: 12, lineHeight: 16, color: theme.textSecondary, textAlign: "center" },
    advice: { flexDirection: "row", gap: 10, padding: 14, borderRadius: 16, backgroundColor: AI_COLORS.navy },
    adviceTitle: { fontSize: 12, fontWeight: "700", color: AI_COLORS.cyan },
    adviceText: { marginTop: 3, fontSize: 14, lineHeight: 19, color: "#FFFFFF" },
    disclaimer: { fontSize: 12, lineHeight: 16, color: theme.textSecondary, textAlign: "center" },
  });
