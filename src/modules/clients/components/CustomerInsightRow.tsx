import React, { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type Translate } from "../../../i18n";
import type { AppTheme } from "../../../types";
import type { CustomerInsight, InsightLevel } from "../utils/customerInsight";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export interface InsightLook {
  color: string;
  tint: string;
  icon: IconName;
}

function withAlpha(color: string, alpha: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : fallback;
}

export function insightLook(level: InsightLevel, theme: AppTheme): InsightLook {
  switch (level) {
    case "good":
      return { color: theme.paymentColor, tint: theme.paymentBg, icon: "checkmark" };
    case "fair":
      return { color: theme.warningColor, tint: withAlpha(theme.warningColor, "1F", theme.inputBackground), icon: "time-outline" };
    case "risky":
      return { color: theme.dangerColor, tint: theme.debtBg, icon: "alert" };
    default:
      return { color: theme.textMuted, tint: theme.inputBackground, icon: "ellipsis-horizontal" };
  }
}

/** The one-line reason under the level: the thing that matters most now. */
export function insightReason(insight: CustomerInsight, t: Translate): string {
  if (insight.level === "new") return t("insight.reasons.new");
  if (insight.overdueDays > 0) return t("insight.reasons.overdue", { count: insight.overdueDays });
  if (insight.isBlacklisted) return t("insight.reasons.blacklisted");
  if (insight.averagePayDays !== null && insight.level !== "risky")
    return t("insight.reasons.payDays", { count: Math.max(1, insight.averagePayDays) });
  return t(`insight.reasons.${insight.level}`);
}

export function insightLevelLabel(level: InsightLevel, t: Translate): string {
  return t(`insight.levels.${level}`);
}

/**
 * The customer's reliability in one line: a colored mark, the level and why.
 * With `onPress` it opens the full summary.
 */
export const CustomerInsightRow = memo(function CustomerInsightRow({
  insight,
  onPress,
  style,
}: {
  insight: CustomerInsight;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const look = insightLook(insight.level, theme);
  const level = insightLevelLabel(insight.level, t);
  const reason = insightReason(insight, t);

  const content = (
    <>
      <View style={[styles.mark, { backgroundColor: look.color }]}>
        <Ionicons name={look.icon} size={16} color="#ffffff" />
      </View>
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={[styles.level, { color: look.color }]} numberOfLines={1}>
            {level}
          </Text>
          <View style={styles.aiChip}>
            <Text style={styles.aiText}>AI</Text>
          </View>
        </View>
        <Text style={styles.reason} numberOfLines={1}>
          {reason}
        </Text>
      </View>
      {onPress ? (
        <View style={styles.more}>
          <Text style={styles.moreText}>{t("insight.more")}</Text>
          <Ionicons name="chevron-forward" size={15} color={theme.primary} />
        </View>
      ) : null}
    </>
  );

  if (!onPress)
    return (
      <View
        accessible
        accessibilityLabel={`${t("insight.title")}: ${level}. ${reason}`}
        style={[styles.row, { backgroundColor: look.tint }, style]}
      >
        {content}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t("insight.title")}: ${level}. ${reason}`}
      accessibilityHint={t("insight.open")}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: look.tint },
        pressed && styles.pressed,
        style,
      ]}
    >
      {content}
    </Pressable>
  );
});

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    row: {
      minHeight: 52,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
    },
    pressed: { opacity: 0.75 },
    mark: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
    },
    copy: { flex: 1, minWidth: 0, gap: 1 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    level: { fontSize: 14, fontWeight: "800", flexShrink: 1 },
    aiChip: {
      paddingHorizontal: 5,
      paddingVertical: 1,
      borderRadius: 5,
      backgroundColor: "#091833",
    },
    aiText: { fontSize: 10, fontWeight: "800", color: "#67E8F9", letterSpacing: 0.3 },
    reason: { fontSize: 13, color: theme.textSecondary },
    more: { flexDirection: "row", alignItems: "center", gap: 2 },
    moreText: { fontSize: 13, fontWeight: "700", color: theme.primary },
  });
}
