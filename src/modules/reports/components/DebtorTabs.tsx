import React, { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import { ms } from "../../../theme/scale";
import type { AppTheme } from "../../../types";
import type { DebtorType } from "../utils/debtorsPage";

const TABS: readonly { type: DebtorType; label: TranslateKey }[] = [
  { type: "top", label: "reports.topDebtors" },
  { type: "overdue", label: "reports.overdueDebtors" },
];

interface Props {
  value: DebtorType;
  /** Null until the server has answered once. */
  counts: Record<DebtorType, number> | null;
  onChange(type: DebtorType): void;
  /** Lower, for a screen with much above its list. */
  compact?: boolean;
}

export const DebtorTabs = memo(function DebtorTabs({ value, counts, onChange, compact = false }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  return (
    <View style={styles.track} accessibilityRole="tablist">
      {TABS.map(({ type, label }) => {
        const on = type === value;
        return (
          <Pressable
            key={type}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={counts ? `${t(label)}, ${counts[type]}` : t(label)}
            hitSlop={compact ? { top: 5, bottom: 5 } : undefined}
            onPress={() => onChange(type)}
            style={({ pressed }) => [styles.tab, compact && styles.tabCompact, on && styles.tabOn, pressed && !on && styles.pressed]}
          >
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.label, on && styles.labelOn]}>
              {t(label)}
            </Text>
            {counts ? <Text style={[styles.count, on && styles.countOn]}>{counts[type]}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    track: { flexDirection: "row", padding: ms(3), gap: ms(2), borderRadius: ms(14), borderWidth: 1,
      borderColor: theme.border, backgroundColor: theme.surface },
    tab: { flex: 1, minWidth: 0, minHeight: ms(42), flexDirection: "row", alignItems: "center", justifyContent: "center",
      gap: ms(5), paddingHorizontal: ms(6), borderRadius: ms(11) },
    tabCompact: { minHeight: ms(34) },
    tabOn: { backgroundColor: theme.primaryLight },
    label: { flexShrink: 1, color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(18), fontWeight: "700" },
    labelOn: { color: theme.primary },
    count: { color: theme.textMuted, fontSize: ms(13), lineHeight: ms(18), fontWeight: "700", fontVariant: ["tabular-nums"] },
    countOn: { color: theme.primary },
    pressed: { opacity: 0.6 },
  });
