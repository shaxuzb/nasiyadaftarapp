import React, { memo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import { getSmsStatusAppearance } from "../utils/smsStatusPresentation";
import { ms } from "../../../theme/scale";

/** Reusable, compact status indicator. Does not affect recipient eligibility. */
export const SmsStatusBadge = memo(function SmsStatusBadge({ status }: {
  status: string | null | undefined;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (!status) return null;
  const appearance = getSmsStatusAppearance(status, theme);
  const label = appearance ? t(appearance.labelKey) : status;
  return (
    <View style={[styles.badge, { backgroundColor: appearance?.background ?? theme.inputBackground }]}
      accessible accessibilityLabel={label}>
      {appearance ? <Ionicons name={appearance.icon} size={12} color={appearance.color} /> : null}
      <Text numberOfLines={1} style={[styles.label, { color: appearance?.color ?? theme.textSecondary }]}>
        {label}
      </Text>
    </View>
  );
});
const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start",
    gap: ms(4), borderRadius: ms(7), paddingHorizontal: ms(6), minHeight: ms(21) },
  label: { fontSize: ms(12), lineHeight: ms(16), fontWeight: "700" },
});
