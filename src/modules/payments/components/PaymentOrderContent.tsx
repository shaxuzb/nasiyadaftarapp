import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useTheme } from "../../../hooks/useTheme";
import {
  formatLocalizedCurrency,
  formatLocalizedDateTime,
  useTranslation,
} from "../../../i18n";
import { radius, spacing, typography } from "../../../theme";
import type { AppTheme } from "../../../types";
import { getPaymentCopy } from "../i18n/paymentCopy";
import type { PaymentOrder } from "../types";
import { ms } from "../../../theme/scale";

function DetailRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text selectable style={styles.rowValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

export function PaymentOrderContent({ order }: { order: PaymentOrder }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { locale } = useTranslation();
  const copy = getPaymentCopy(locale).order;
  const successful = order.status === "paid" && order.isFulfilled;
  const accent = successful
    ? theme.successColor
    : order.status === "failed" ||
        order.status === "expired" ||
        order.status === "refunded"
      ? theme.dangerColor
      : order.status === "cancelled"
        ? theme.textMuted
        : order.status === "holding"
          ? theme.warningColor
          : theme.primary;

  return (
    <>
      <View style={styles.hero}>
        <View style={[styles.icon, { backgroundColor: `${accent}18` }]}>
          <Ionicons
            name={successful ? "checkmark-circle" : "card-outline"}
            size={28}
            color={accent}
          />
        </View>
        <Text style={styles.productName}>{order.productName}</Text>
        <Text style={[styles.amount, { color: accent }]}>
          {formatLocalizedCurrency(order.amount, locale)}
        </Text>
        <Text style={[styles.status, { color: accent }]}>
          {successful ? copy.fulfilled : copy.status[order.status]}
        </Text>
      </View>

      <View style={styles.details}>
        <DetailRow label={copy.orderId} value={String(order.id)} />
        {order.provider ? (
          <DetailRow label={copy.provider} value={order.provider} />
        ) : null}
        {order.accountNumber ? (
          <DetailRow label={copy.account} value={order.accountNumber} />
        ) : null}
        <DetailRow
          label={copy.created}
          value={formatLocalizedDateTime(order.createdDate, locale)}
        />
        {order.paidDate ? (
          <DetailRow
            label={copy.paid}
            value={formatLocalizedDateTime(order.paidDate, locale)}
          />
        ) : null}
        {order.fulfilledDate ? (
          <DetailRow
            label={copy.fulfilledAt}
            value={formatLocalizedDateTime(order.fulfilledDate, locale)}
          />
        ) : null}
      </View>
    </>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    hero: {
      alignItems: "center",
      gap: ms(5),
      paddingVertical: spacing.sm,
    },
    icon: {
      width: ms(51),
      height: ms(51),
      borderRadius: ms(27),
      alignItems: "center",
      justifyContent: "center",
      marginBottom: ms(3),
    },
    productName: {
      ...typography.headingMedium,
      color: theme.text,
      textAlign: "center",
    },
    amount: {
      fontSize: ms(26),
      lineHeight: ms(32),
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
    status: {
      ...typography.bodySmall,
      fontWeight: "700",
      textAlign: "center",
    },
    details: {
      paddingHorizontal: spacing.md,
      backgroundColor: theme.surfaceElevated,
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: radius.lg,
    },
    row: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    rowLabel: {
      ...typography.caption,
      color: theme.textSecondary,
    },
    rowValue: {
      flex: 1,
      ...typography.bodySmall,
      color: theme.text,
      fontWeight: "700",
      textAlign: "right",
    },
  });
