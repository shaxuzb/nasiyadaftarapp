import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useTheme } from "../../../hooks/useTheme";
import { MONTH_SHORT_KEYS } from "../../../i18n/calendarLabels";
import { useTranslation, type Translate, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { useMoney } from "../../currency/hooks/useMoney";
import type { CustomerInsight } from "../utils/customerInsight";
import { insightLevelLabel, insightLook } from "./CustomerInsightRow";

function summaryOf(insight: CustomerInsight, t: Translate): string {
  const parts = [t(`insight.summary.${insight.level}` as TranslateKey)];
  if (insight.overdueDays > 0) parts.push(t("insight.summary.overdue", { count: insight.overdueDays }));
  else if (insight.level !== "new") parts.push(t("insight.summary.noOverdue"));
  if (insight.isBlacklisted) parts.push(t("insight.summary.blacklisted"));
  return parts.join(" ");
}

/**
 * Everything the summary is built from, on one screen: the level and two
 * sentences, three numbers, the last six months, the main facts and one tip.
 */
export function CustomerInsightSheet({ props, closeSheet }: SheetRenderProps<"customerInsight">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const money = useMoney();
  const { insight, customerName, balance } = props;
  const look = insightLook(insight.level, theme);
  const days = (count: number) => t("insight.stats.days", { count });

  const stats = [
    {
      key: "onTime",
      value: insight.settledCount > 0 ? `${insight.onTimeCount} / ${insight.settledCount}` : "—",
      label: t("insight.stats.onTime"),
      color: insight.settledCount === 0 ? theme.text : insight.onTimeCount / insight.settledCount >= 0.8 ? theme.paymentColor : theme.dangerColor,
    },
    {
      key: "average",
      value: insight.averagePayDays === null ? "—" : days(Math.max(1, insight.averagePayDays)),
      label: t("insight.stats.averageDays"),
      color: theme.text,
    },
    {
      key: "overdue",
      value: days(insight.overdueDays),
      label: t("insight.stats.overdue"),
      color: insight.overdueDays > 0 ? theme.dangerColor : theme.paymentColor,
    },
  ];
  const facts = [
    ...(balance === undefined
      ? []
      : [{ key: "balance", label: t("transactions.balance"), value: money.formatBalance(balance), color: balance > 0 ? theme.debtColor : theme.paymentColor }]),
    { key: "taken", label: t("insight.facts.taken"), value: money.format(insight.totalTaken), color: theme.text },
    {
      key: "since",
      label: t("insight.facts.since"),
      value:
        insight.monthsAsCustomer === null
          ? "—"
          : insight.monthsAsCustomer < 1
            ? t("insight.facts.sinceNew")
            : t("insight.facts.sinceMonths", { count: insight.monthsAsCustomer }),
      color: theme.text,
    },
    {
      key: "blacklist",
      label: t("insight.facts.blacklist"),
      value: insight.isBlacklisted ? t("insight.facts.yes") : t("insight.facts.no"),
      color: insight.isBlacklisted ? theme.dangerColor : theme.paymentColor,
    },
  ];
  const monthColor = (state: string) =>
    state === "ok" ? theme.paymentColor : state === "late" ? theme.dangerColor : theme.border;
  const monthLabel = (state: string) =>
    state === "ok" ? t("insight.months.ok") : state === "late" ? t("insight.months.late") : t("insight.months.none");

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.aiMark}>
          <Ionicons name="sparkles" size={16} color="#22D3EE" />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title} numberOfLines={1}>
            {t("insight.about", { name: customerName })}
          </Text>
          <Text style={styles.subtitle}>{t("insight.basis")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          hitSlop={6}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={theme.textSecondary} />
        </Pressable>
      </View>

      <BottomSheetScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.hero, { backgroundColor: look.tint }]}>
          <View style={styles.heroTop}>
            <View style={[styles.heroMark, { backgroundColor: look.color }]}>
              <Ionicons name={look.icon} size={22} color="#ffffff" />
            </View>
            <View style={styles.heroCopy}>
              <Text style={[styles.heroLevel, { color: look.color }]}>
                {insightLevelLabel(insight.level, t)}
              </Text>
              {insight.score > 0 ? (
                <View
                  accessible
                  accessibilityLabel={t("insight.meter", { count: insight.score })}
                  style={styles.meter}
                >
                  {[0, 1, 2, 3, 4].map((i) => (
                    <View
                      key={i}
                      style={[styles.meterStep, { backgroundColor: i < insight.score ? look.color : theme.border }]}
                    />
                  ))}
                </View>
              ) : null}
            </View>
          </View>
          <Text style={styles.summary}>{summaryOf(insight, t)}</Text>
        </View>

        <View style={styles.stats}>
          {stats.map((stat) => (
            <View key={stat.key} style={styles.stat}>
              <Text style={[styles.statValue, { color: stat.color }]} numberOfLines={1} adjustsFontSizeToFit>
                {stat.value}
              </Text>
              <Text style={styles.statLabel}>{stat.label}</Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <View style={styles.monthsHead}>
            <Text style={styles.cardTitle}>{t("insight.months.title")}</Text>
            <View style={styles.legend}>
              {(["ok", "late"] as const).map((state) => (
                <View key={state} style={styles.legendItem}>
                  <View style={[styles.legendDot, { backgroundColor: monthColor(state) }]} />
                  <Text style={styles.legendText}>{monthLabel(state)}</Text>
                </View>
              ))}
            </View>
          </View>
          <View style={styles.months}>
            {insight.months.map((month, index) => {
              const name = t(MONTH_SHORT_KEYS[month.month]);
              return (
                <View
                  key={`${index}-${month.month}`}
                  accessible
                  accessibilityLabel={`${name}: ${monthLabel(month.state)}`}
                  style={styles.month}
                >
                  <View style={[styles.monthBar, { backgroundColor: monthColor(month.state) }]} />
                  <Text style={styles.monthName} numberOfLines={1}>
                    {name}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>

        <View style={styles.facts}>
          {facts.map((fact, index) => (
            <View key={fact.key} style={[styles.fact, index > 0 && styles.factBorder]}>
              <Text style={styles.factLabel}>{fact.label}</Text>
              <Text style={[styles.factValue, { color: fact.color }]} numberOfLines={1}>
                {fact.value}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.advice}>
          <Ionicons name="bulb-outline" size={18} color="#67E8F9" />
          <View style={styles.adviceCopy}>
            <Text style={styles.adviceTitle}>{t("insight.advice.title")}</Text>
            <Text style={styles.adviceText}>{t(`insight.advice.${insight.level}` as TranslateKey)}</Text>
          </View>
        </View>
      </BottomSheetScrollView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    root: { flex: 1 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingLeft: 16,
      paddingRight: 8,
      paddingBottom: 6,
    },
    aiMark: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: "#091833",
      alignItems: "center",
      justifyContent: "center",
    },
    headerCopy: { flex: 1, minWidth: 0 },
    title: { fontSize: 17, fontWeight: "700", color: theme.text },
    subtitle: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    content: { paddingHorizontal: 16, paddingTop: 6, gap: 12 },
    hero: { padding: 16, borderRadius: 20, gap: 12 },
    heroTop: { flexDirection: "row", alignItems: "center", gap: 12 },
    heroMark: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
    heroCopy: { flex: 1, minWidth: 0, gap: 6 },
    heroLevel: { fontSize: 20, fontWeight: "800" },
    meter: { flexDirection: "row", gap: 3, maxWidth: 150 },
    meterStep: { flex: 1, height: 5, borderRadius: 3 },
    summary: { fontSize: 15, lineHeight: 21, color: theme.text },
    stats: { flexDirection: "row", gap: 8 },
    stat: {
      flex: 1,
      minWidth: 0,
      paddingVertical: 10,
      paddingHorizontal: 6,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      alignItems: "center",
      gap: 3,
    },
    statValue: { fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
    statLabel: { fontSize: 11.5, lineHeight: 14, color: theme.textSecondary, textAlign: "center" },
    card: {
      padding: 14,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
      gap: 10,
    },
    cardTitle: { fontSize: 14, fontWeight: "700", color: theme.text },
    monthsHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    legend: { flexDirection: "row", gap: 10 },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 4 },
    legendDot: { width: 8, height: 8, borderRadius: 2 },
    legendText: { fontSize: 11.5, color: theme.textSecondary },
    months: { flexDirection: "row", gap: 6 },
    month: { flex: 1, alignItems: "center", gap: 5 },
    monthBar: { alignSelf: "stretch", height: 26, borderRadius: 8 },
    monthName: { fontSize: 11, color: theme.textSecondary },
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
    factLabel: { fontSize: 14, color: theme.textSecondary },
    factValue: { fontSize: 14, fontWeight: "700", flexShrink: 1, textAlign: "right" },
    advice: {
      flexDirection: "row",
      gap: 10,
      padding: 14,
      borderRadius: 16,
      backgroundColor: "#091833",
    },
    adviceCopy: { flex: 1, gap: 2 },
    adviceTitle: { fontSize: 12, fontWeight: "700", color: "#67E8F9" },
    adviceText: { fontSize: 14, lineHeight: 19, color: "#ffffff" },
  });
}
