import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { getInitials } from "../../../utils";
import { useMoney } from "../../currency/hooks/useMoney";
import type { Customer } from "../../clients/types";
import type { AssistantCard } from "../types";

interface CardActions {
  onOpenCustomer(customerId: number): void;
  onWrite(customer: Customer): void;
  onShowAll(kind: "due_today" | "overdue" | "top_debtors" | "today"): void;
  readOnly: boolean;
}

const LIST_TITLES: Record<"due_today" | "overdue" | "top_debtors", TranslateKey> = {
  due_today: "ai.cards.dueTodayTitle",
  overdue: "ai.cards.overdueTitle",
  top_debtors: "ai.cards.topDebtorsTitle",
};

/** The data an answer is about, drawn under it. */
export function AssistantCardView({ card, actions }: { card: AssistantCard; actions: CardActions }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const money = useMoney();

  if (card.type === "summary") {
    return (
      <View style={styles.card}>
        <Text style={styles.caption}>{t("ai.cards.totalDebt")}</Text>
        <Text style={[styles.big, { color: theme.debtColor }]} adjustsFontSizeToFit numberOfLines={1}>
          {money.format(card.totalDebt)}
        </Text>
        <View style={styles.tiles}>
          <Tile styles={styles} label={t("ai.cards.debtors")} value={t("ai.cards.count", { count: card.debtors })} />
          {card.dueToday !== null ? (
            <Tile styles={styles} label={t("ai.cards.dueToday")} value={t("ai.cards.count", { count: card.dueToday })} />
          ) : null}
          <Tile
            styles={styles}
            label={t("ai.cards.overdue")}
            value={t("ai.cards.count", { count: card.overdue })}
            tone={card.overdue > 0 ? theme.dangerColor : undefined}
          />
        </View>
      </View>
    );
  }

  if (card.type === "customer") {
    const { customer } = card;
    const balance = customer.currentBalance ?? 0;
    return (
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.avatar}>
            <Text style={styles.initials}>{getInitials(customer)}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{customer.fullName}</Text>
            {customer.phone ? <Text style={styles.muted}>{customer.phone}</Text> : null}
          </View>
        </View>
        <Text style={[styles.caption, styles.gapTop]}>{t("ai.cards.currentDebt")}</Text>
        <Text
          style={[styles.big, { color: balance > 0 ? theme.debtColor : theme.paymentColor }]}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {money.formatBalance(balance)}
        </Text>
        {card.history.length ? (
          <View style={styles.history}>
            <Text style={styles.overline}>{t("ai.cards.recent")}</Text>
            {card.history.slice(0, 3).map((item) => {
              const debt = item.type === "debt";
              return (
                <View key={item.id} style={styles.historyRow}>
                  <View style={[styles.sign, { backgroundColor: debt ? theme.debtBg : theme.paymentBg }]}>
                    <Text style={[styles.signText, { color: debt ? theme.debtColor : theme.paymentColor }]}>
                      {debt ? "+" : "−"}
                    </Text>
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitle} numberOfLines={1}>
                      {item.note || t(debt ? "ai.proposal.debt" : "ai.proposal.payment")}
                    </Text>
                    <Text style={styles.muted}>
                      {item.date.slice(0, 10)}
                      {debt && item.dueDate ? ` · ${t("ai.proposal.dueDate")}: ${item.dueDate}` : ""}
                    </Text>
                  </View>
                  <Text style={[styles.amount, { color: debt ? theme.debtColor : theme.paymentColor }]}>
                    {money.format(item.amount)}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
        <View style={styles.buttons}>
          <Pressable
            accessibilityRole="button"
            onPress={() => actions.onOpenCustomer(customer.id)}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryText}>{t("ai.cards.openProfile")}</Text>
          </Pressable>
          {actions.readOnly ? null : (
            <Pressable
              accessibilityRole="button"
              onPress={() => actions.onWrite(customer)}
              style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>{t("ai.cards.write")}</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  if (card.type === "today") {
    const { activity } = card;
    return (
      <View style={[styles.card, styles.flush]}>
        <View style={styles.split}>
          <View style={[styles.splitCell, styles.splitDivider]}>
            <Text style={styles.caption}>{t("ai.cards.todayDebts", { count: activity.debtCount })}</Text>
            <Text style={[styles.medium, { color: theme.debtColor }]}>+{money.format(activity.debtSum)}</Text>
          </View>
          <View style={styles.splitCell}>
            <Text style={styles.caption}>{t("ai.cards.todayPayments", { count: activity.paymentCount })}</Text>
            <Text style={[styles.medium, { color: theme.paymentColor }]}>−{money.format(activity.paymentSum)}</Text>
          </View>
        </View>
        {activity.items.slice(0, 4).map((item, index) => (
          <Pressable
            key={`${item.customerId}-${index}`}
            accessibilityRole="button"
            onPress={() => actions.onOpenCustomer(item.customerId)}
            style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}
          >
            <View style={styles.flex}>
              <Text style={styles.itemTitle} numberOfLines={1}>{item.name}</Text>
              {item.note ? <Text style={styles.muted} numberOfLines={1}>{item.note}</Text> : null}
            </View>
            <Text style={[styles.amount, { color: item.type === "debt" ? theme.debtColor : theme.paymentColor }]}>
              {item.type === "debt" ? "+" : "−"}
              {money.format(item.amount)}
            </Text>
          </Pressable>
        ))}
        {activity.partial ? <Text style={[styles.muted, styles.footnote]}>{t("ai.cards.partial")}</Text> : null}
      </View>
    );
  }

  // A list of customers.
  return (
    <View style={[styles.card, styles.flush]}>
      <View style={styles.listHeader}>
        <Text style={styles.itemTitle}>{t(LIST_TITLES[card.kind])}</Text>
        <Text style={[styles.amount, { color: theme.debtColor }]}>{money.format(card.total)}</Text>
      </View>
      {card.items.length === 0 ? (
        <Text style={[styles.muted, styles.footnote]}>{t("ai.cards.empty")}</Text>
      ) : (
        card.items.slice(0, 4).map((item) => (
          <Pressable
            key={item.customerId}
            accessibilityRole="button"
            onPress={() => actions.onOpenCustomer(item.customerId)}
            style={({ pressed }) => [styles.listRow, pressed && styles.pressed]}
          >
            <Text style={[styles.itemTitle, styles.flex]} numberOfLines={1}>{item.name}</Text>
            <Text style={[styles.amount, { color: theme.debtColor }]}>{money.format(item.amount)}</Text>
          </Pressable>
        ))
      )}
      {card.items.length > 4 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => actions.onShowAll(card.kind)}
          style={({ pressed }) => [styles.showAll, pressed && styles.pressed]}
        >
          <Text style={styles.link}>{t("ai.cards.showAll", { count: card.items.length })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Tile({
  styles,
  label,
  value,
  tone,
}: {
  styles: ReturnType<typeof createStyles>;
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileLabel} numberOfLines={1}>{label}</Text>
      <Text style={[styles.tileValue, tone ? { color: tone } : null]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

export const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: 16,
      padding: 12,
      backgroundColor: theme.surface,
    },
    flush: { padding: 0, overflow: "hidden" },
    flex: { flex: 1, minWidth: 0 },
    row: { flexDirection: "row", alignItems: "center", gap: 12 },
    gapTop: { marginTop: 12 },
    caption: { fontSize: 12, color: theme.textSecondary },
    overline: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4, color: theme.textSecondary, marginBottom: 2 },
    big: { fontSize: 22, fontWeight: "800", letterSpacing: -0.5, marginTop: 2, fontVariant: ["tabular-nums"] },
    medium: { fontSize: 16, fontWeight: "800", marginTop: 2, fontVariant: ["tabular-nums"] },
    tiles: { flexDirection: "row", gap: 6, marginTop: 10 },
    tile: { flex: 1, paddingHorizontal: 8, paddingVertical: 7, borderRadius: 10, backgroundColor: theme.inputBackground },
    tileLabel: { fontSize: 11, color: theme.textSecondary },
    tileValue: { fontSize: 14, fontWeight: "700", color: theme.text, marginTop: 2 },
    avatar: {
      width: 36,
      height: 36,
      borderRadius: 11,
      backgroundColor: theme.primaryLight,
      alignItems: "center",
      justifyContent: "center",
    },
    initials: { fontSize: 13, fontWeight: "800", color: theme.primary },
    name: { fontSize: 15, fontWeight: "700", color: theme.text },
    muted: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    history: { marginTop: 12, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 },
    historyRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
    sign: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    signText: { fontSize: 16, fontWeight: "800" },
    itemTitle: { fontSize: 13.5, fontWeight: "600", color: theme.text },
    amount: { fontSize: 13.5, fontWeight: "800", fontVariant: ["tabular-nums"] },
    buttons: { flexDirection: "row", gap: 10, marginTop: 12 },
    secondary: {
      flex: 1,
      minHeight: 40,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
    },
    secondaryText: { fontSize: 13.5, fontWeight: "600", color: theme.text },
    primary: {
      flex: 1,
      minHeight: 40,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primary,
    },
    primaryText: { fontSize: 13.5, fontWeight: "700", color: "#FFFFFF" },
    pressed: { opacity: 0.8 },
    split: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: theme.border },
    splitCell: { flex: 1, paddingVertical: 12, paddingHorizontal: 14 },
    splitDivider: { borderRightWidth: 1, borderRightColor: theme.border },
    listHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    listRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
    },
    showAll: { minHeight: 44, alignItems: "center", justifyContent: "center" },
    link: { fontSize: 14, fontWeight: "600", color: theme.primary },
    footnote: { paddingHorizontal: 14, paddingVertical: 10 },
  });
