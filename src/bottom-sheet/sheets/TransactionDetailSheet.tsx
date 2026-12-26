import React, { useMemo } from "react";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SheetRenderProps } from "../types";
import { AppTheme } from "../../types";
import { useTheme } from "../../hooks/useTheme";
import {
  formatLocalizedDateTime,
  useTranslation,
} from "../../i18n";
import { useMoney } from "../../modules/currency/hooks/useMoney";
import { formatDateOnly } from "../../i18n/calendarLabels";
import { ms } from "../../theme/scale";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface DetailRowProps {
  icon: IconName;
  label: string;
  value: string;
}

function DetailRow({ icon, label, value }: DetailRowProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={17} color={theme.textSecondary} />
      </View>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={styles.detailValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

export function TransactionDetailSheet({
  props,
  closeSheet,
}: SheetRenderProps<"transactionDetail">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { locale, t } = useTranslation();
  const money = useMoney();
  const { transaction } = props;
  const isDebt = transaction.type === "debt";
  const accentColor = isDebt ? theme.debtColor : theme.paymentColor;
  const accentBackground = isDebt ? theme.debtBg : theme.paymentBg;
  const title = isDebt
    ? t("transactions.detailDebt")
    : t("transactions.detailPayment");
  const note =
    transaction.note?.trim() ||
    (isDebt ? t("transactions.noteEmptyDebt") : t("transactions.noteEmptyPayment"));

  return (
    <BottomSheetScrollView
      // Sized to its content, so the bottom inset is the sheet's own to keep.
      contentContainerStyle={[styles.content, { paddingBottom: 28 + insets.bottom }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <View
          style={[styles.headerIcon, { backgroundColor: accentBackground }]}
        >
          <Ionicons
            name={isDebt ? "arrow-down" : "arrow-up"}
            size={23}
            color={accentColor}
          />
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text selectable style={styles.customerName} numberOfLines={2}>
          {props.customerName}
        </Text>
      </View>

      <View
        style={[
          styles.amountCard,
          { backgroundColor: accentBackground, borderColor: accentColor },
        ]}
      >
        <Text style={styles.amountLabel}>
          {isDebt ? t("transactions.debtAmount") : t("transactions.paymentAmount")}
        </Text>
        <Text selectable style={[styles.amount, { color: accentColor }]}>
          {isDebt ? "−" : "+"} {money.format(transaction.amount)}
        </Text>
        <Text selectable style={styles.amountDate}>
          {formatLocalizedDateTime(transaction.date, locale)}
        </Text>
      </View>

      <View style={styles.detailsCard}>
        <DetailRow
          icon="person-outline"
          label={t("transactions.customer")}
          value={props.customerName}
        />
        <View style={styles.rowDivider} />
        <DetailRow
          icon="swap-vertical-outline"
          label={t("transactions.type")}
          value={isDebt ? t("common.debt") : t("common.payment")}
        />
        <View style={styles.rowDivider} />
        <DetailRow
          icon="calendar-outline"
          label={t("transactions.date")}
          value={formatLocalizedDateTime(transaction.date, locale)}
        />
        {isDebt && transaction.dueDate ? (
          <DetailRow
            icon="alarm-outline"
            label={t("transactions.dueDate")}
            value={formatDateOnly(transaction.dueDate, t)}
          />
        ) : null}
        <View style={styles.rowDivider} />
        <DetailRow icon="document-text-outline" label={t("transactions.note")} value={note} />
        <View style={styles.rowDivider} />
        <DetailRow
          icon="key-outline"
          label={t("transactions.transactionId")}
          // Not yet on the server: it has no number there yet.
          value={transaction.pendingSync ? "—" : String(transaction.id)}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("transactions.close")}
        onPress={() => closeSheet()}
        style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
      >
        <Text style={styles.closeButtonText}>{t("transactions.close")}</Text>
      </Pressable>
    </BottomSheetScrollView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: {
      paddingHorizontal: ms(14),
      paddingTop: ms(4),
      paddingBottom: ms(25),
      gap: ms(12),
      backgroundColor: theme.surface,
    },
    header: {
      alignItems: "center",
      gap: ms(3),
      paddingBottom: ms(2),
    },
    headerIcon: {
      width: ms(43),
      height: ms(43),
      borderRadius: ms(23),
      alignItems: "center",
      justifyContent: "center",
      marginBottom: ms(3),
    },
    title: {
      color: theme.text,
      fontSize: ms(20),
      lineHeight: ms(26),
      fontWeight: "800",
      letterSpacing: -0.3,
    },
    customerName: {
      color: theme.textSecondary,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "500",
    },
    amountCard: {
      alignItems: "center",
      paddingHorizontal: ms(14),
      paddingVertical: ms(13),
      borderWidth: 1,
      borderRadius: ms(16),
      borderCurve: "continuous",
    },
    amountLabel: {
      color: theme.textSecondary,
      fontSize: ms(12),
      lineHeight: ms(17),
      fontWeight: "600",
    },
    amount: {
      marginTop: ms(2),
      fontSize: ms(25),
      lineHeight: ms(32),
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    amountDate: {
      marginTop: ms(2),
      color: theme.textMuted,
      fontSize: ms(12),
      lineHeight: ms(16),
    },
    detailsCard: {
      paddingHorizontal: ms(11),
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(16),
      borderCurve: "continuous",
    },
    detailRow: {
      minHeight: ms(47),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(8),
    },
    detailIcon: {
      width: ms(30),
      height: ms(30),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(10),
      backgroundColor: theme.inputBackground,
    },
    detailLabel: {
      width: ms(99),
      color: theme.textSecondary,
      fontSize: ms(12),
      lineHeight: ms(17),
      fontWeight: "500",
    },
    detailValue: {
      minWidth: 0,
      flex: 1,
      color: theme.text,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
      textAlign: "right",
    },
    rowDivider: {
      height: 1,
      backgroundColor: theme.border,
    },
    closeButton: {
      minHeight: ms(43),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.inputBackground,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(14),
      borderCurve: "continuous",
    },
    closeButtonText: {
      color: theme.text,
      fontSize: ms(14),
      lineHeight: ms(19),
      fontWeight: "800",
    },
    pressed: {
      opacity: 0.7,
    },
  });
