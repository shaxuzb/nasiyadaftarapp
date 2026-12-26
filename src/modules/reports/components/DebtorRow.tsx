import React, { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useTheme } from "../../../hooks/useTheme";
import { formatLocalizedCurrency, useTranslation } from "../../../i18n";
import { ms } from "../../../theme/scale";
import type { AppTheme } from "../../../types";
import type { Debtor } from "../utils/debtorsPage";

function getNameInitials(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "M";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** One set of styles per theme for the whole list, not one per row. */
export function useDebtorRowStyles() {
  const theme = useTheme();
  return useMemo(() => createStyles(theme), [theme]);
}

interface Props {
  item: Debtor;
  index: number;
  isLast: boolean;
  /** The currency the amounts are in. */
  currencyCode: string;
  styles: ReturnType<typeof createStyles>;
  mutedColor: string;
  onOpen(clientId: number): void;
}

export const DebtorRow = memo(function DebtorRow({ item, index, isLast, currencyCode, styles, mutedColor, onOpen }: Props) {
  const { locale, t } = useTranslation();
  const balanceText = formatLocalizedCurrency(item.balance, locale, currencyCode);
  const lateText =
    item.overdueAmount > 0
      ? [
          formatLocalizedCurrency(item.overdueAmount, locale, currencyCode),
          item.overdueDays > 0 ? t("reports.lateDays", { count: item.overdueDays }) : "",
        ].filter(Boolean).join(" · ")
      : null;
  // A late customer without a phone: the late line alone, not a third one.
  const phoneText = item.phoneNumber || (lateText ? null : t("customers.phoneMissing"));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[item.fullName, balanceText, lateText].filter(Boolean).join(", ")}
      onPress={() => onOpen(item.clientId)}
      style={({ pressed }) => [styles.row, index === 0 && styles.first, isLast && styles.last, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{getNameInitials(item.fullName)}</Text>
      </View>
      <View style={styles.body}>
        <View style={styles.line}>
          <Text style={styles.debtorName} numberOfLines={2}>{item.fullName}</Text>
          <Text style={styles.balance} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72}>{balanceText}</Text>
        </View>
        {phoneText ? <Text style={styles.phone} numberOfLines={1}>{phoneText}</Text> : null}
        {lateText ? <Text style={styles.late} numberOfLines={1}>{lateText}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={14} color={mutedColor} />
    </Pressable>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    row: { minHeight: ms(59), flexDirection: "row", alignItems: "center", gap: ms(10), paddingHorizontal: ms(11),
      paddingVertical: ms(9), backgroundColor: theme.surface, borderLeftWidth: 1, borderRightWidth: 1,
      borderBottomWidth: 1, borderColor: theme.border },
    first: { borderTopWidth: 1, borderTopLeftRadius: ms(18), borderTopRightRadius: ms(18) },
    last: { borderBottomLeftRadius: ms(18), borderBottomRightRadius: ms(18) },
    pressed: { opacity: 0.7 },
    avatar: { width: ms(39), height: ms(39), borderRadius: ms(20), alignItems: "center", justifyContent: "center",
      backgroundColor: theme.primaryLight },
    avatarText: { color: theme.primary, fontSize: ms(14), fontWeight: "800" },
    body: { flex: 1, minWidth: 0, gap: ms(1) },
    line: { flexDirection: "row", alignItems: "flex-start", gap: ms(8) },
    debtorName: { flex: 1, minWidth: 0, color: theme.text, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
    // Plain, so that red on this list always means "late".
    balance: { maxWidth: "52%", color: theme.text, fontSize: ms(15), lineHeight: ms(20), fontWeight: "800",
      textAlign: "right", fontVariant: ["tabular-nums"] },
    phone: { color: theme.textMuted, fontSize: ms(13), lineHeight: ms(17), fontVariant: ["tabular-nums"] },
    late: { color: theme.dangerColor, fontSize: ms(13), lineHeight: ms(18), fontWeight: "700", fontVariant: ["tabular-nums"] },
  });
