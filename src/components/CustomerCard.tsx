import React, { memo, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { AppTheme, Customer } from "../types";
import { PressableScale } from "./motion";
import { getFullName, getInitials } from "../utils";
import { useMoney } from "../modules/currency/hooks/useMoney";
import { useTheme } from "../hooks/useTheme";
import { useTranslation } from "../i18n";
import { BlacklistBadge } from "../modules/clients/components/BlacklistBadge";
import { isCustomerBlacklisted } from "../modules/clients/utils/blacklist";
import { ms } from "../theme/scale";

interface Props {
  customer: Customer;
  balance: number;
  onPress: () => void;
}

export const CustomerCard = memo(function CustomerCard({
  customer,
  balance,
  onPress,
}: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const money = useMoney();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const blacklisted = isCustomerBlacklisted(customer);
  const fullName = getFullName(customer, t("transactions.customerFallback"));
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${fullName}, ${money.formatBalance(balance)}${
        blacklisted ? `. ${t("customers.blacklistWarning")}` : ""
      }`}
      accessibilityHint={t("common.openTransactionSheet")}
      onPress={onPress}
      scaleTo={0.985}
      style={styles.card}
    >
      <View style={styles.avatar}>
        <Text style={styles.initials}>{getInitials(customer)}</Text>
      </View>
      <View style={styles.info}>
        {/* Wraps rather than cuts: a name such as "Sherzod aka Mahalla fuqaro
            yig'inidan" is how the seller tells two customers apart. */}
        <Text style={styles.name} numberOfLines={3}>
          {fullName}
        </Text>
        <Text
          style={[styles.phone, !customer.phone.trim() && styles.phoneMissing]}
          numberOfLines={1}
        >
          {customer.phone.trim() || t("customers.phoneMissing")}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={[
          styles.balance,
          { color: balance > 0 ? theme.debtColor : theme.paymentColor },
        ]}
      >
        {money.formatBalance(balance)}
      </Text>
      <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
      {blacklisted ? (
        <BlacklistBadge
          style={styles.blacklistCorner}
          customerId={customer.id}
          customerName={fullName}
        />
      ) : null}
    </PressableScale>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: {
      minHeight: ms(61),
      paddingLeft: ms(11),
      paddingRight: ms(9),
      paddingVertical: ms(11),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      backgroundColor: theme.surface,
      borderRadius: ms(18),
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: theme.border,
      boxShadow: theme.cardShadow,
    },
    avatar: {
      width: ms(43),
      height: ms(43),
      borderRadius: ms(23),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryLight,
    },
    initials: { fontSize: ms(16), fontWeight: "800", color: theme.primary },
    info: { flex: 1, minWidth: 0, gap: ms(2) },
    // Sits on the top edge, clear of the name, balance and chevron. -5 matches
    // the list's top padding, so the first card's badge is not clipped.
    blacklistCorner: { position: "absolute", top: -5, right: 12 },
    name: {
      color: theme.text,
      fontSize: ms(16),
      lineHeight: ms(21),
      fontWeight: "700",
    },
    phone: {
      color: theme.textSecondary,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontVariant: ["tabular-nums"],
    },
    phoneMissing: { color: theme.textMuted },
    balance: {
      maxWidth: "38%",
      color: theme.debtColor,
      fontSize: ms(15),
      fontWeight: "800",
      fontVariant: ["tabular-nums"],
    },
  });
