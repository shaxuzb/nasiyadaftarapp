import React, { memo, useCallback, useMemo, useState } from "react";
import { StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { hapticTap } from "../../../utils/haptics";
import { disableWakeWord, enableWakeWord, useWakeWord } from "./wakeWordStore";

/**
 * One row: «"Salom Qarz Daftar" bilan ochish» and a switch. While the model
 * downloads (once) the line under it shows how far along it is.
 */
export const WakeWordToggle = memo(function WakeWordToggle() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const { available, enabled, phase, percent } = useWakeWord();
  const [denied, setDenied] = useState(false);

  const toggle = useCallback(async (next: boolean) => {
    hapticTap();
    setDenied(false);
    if (!next) {
      await disableWakeWord();
      return;
    }
    if ((await enableWakeWord()) === "permission") setDenied(true);
  }, []);

  if (!available) return null;

  const downloading = phase === "downloading";
  const hint = denied
    ? t("ai.errors.micPermission")
    : downloading
      ? t("ai.wake.downloading", { percent })
      : phase === "error"
        ? t("ai.wake.failed")
        : enabled
          ? t("ai.wake.on")
          : t("ai.wake.hint");
  const warn = denied || phase === "error";

  return (
    <View style={styles.row}>
      <View style={[styles.icon, enabled && styles.iconOn]}>
        <Ionicons name={enabled ? "ear" : "ear-outline"} size={16} color={enabled ? "#ffffff" : theme.primary} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.title} numberOfLines={1}>
          {t("ai.wake.title")}
        </Text>
        <Text style={[styles.hint, warn && { color: theme.dangerColor }]} numberOfLines={2}>
          {hint}
        </Text>
        {downloading ? (
          <View style={styles.track}>
            <View style={[styles.bar, { width: `${Math.max(4, percent)}%` }]} />
          </View>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={t("ai.wake.title")}
        value={enabled || downloading}
        disabled={downloading}
        onValueChange={(value) => void toggle(value)}
        trackColor={{ false: theme.border, true: theme.primaryLight }}
        thumbColor={enabled || downloading ? theme.primary : theme.textMuted}
        ios_backgroundColor={theme.border}
      />
    </View>
  );
});

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginTop: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 14,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    flex: { flex: 1, minWidth: 0 },
    icon: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryLight,
    },
    iconOn: { backgroundColor: theme.primary },
    title: { fontSize: 13.5, fontWeight: "700", color: theme.text },
    hint: { fontSize: 12, lineHeight: 16, color: theme.textSecondary, marginTop: 1 },
    track: { height: 3, borderRadius: 2, backgroundColor: theme.border, marginTop: 6, overflow: "hidden" },
    bar: { height: 3, borderRadius: 2, backgroundColor: theme.primary },
  });
}
