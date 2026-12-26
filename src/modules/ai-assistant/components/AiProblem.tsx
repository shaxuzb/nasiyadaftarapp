import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { isUnreachable } from "../backend/aiContract";
import { ms } from "../../../theme/scale";

/** The assistant itself is down or used up; other problems need no headline. */
export function problemTitle(key: TranslateKey): TranslateKey | null {
  if (key === "ai.errors.busy") return "ai.outage.busy";
  if (key === "ai.errors.quota" || key === "ai.errors.planLimit") return "ai.outage.limit";
  return null;
}

/** Asking again cannot help until the limit renews or something is written. */
export const canRetry = (key: TranslateKey) =>
  key !== "ai.errors.quota" && key !== "ai.errors.planLimit" && key !== "ai.analysis.noData";

const iconFor = (key: TranslateKey): React.ComponentProps<typeof Ionicons>["name"] => {
  if (key === "ai.errors.quota" || key === "ai.errors.planLimit") return "hourglass-outline";
  if (key === "ai.errors.busy" || isUnreachable(key)) return "cloud-offline-outline";
  if (key === "ai.analysis.noData") return "document-text-outline";
  return "alert-circle-outline";
};

/** Why there is no answer, in the middle of the sheet, and what to do about it. */
export function AiProblem({
  problem,
  detail,
  action,
}: {
  problem: TranslateKey;
  /** One more line, such as the day the limit renews. */
  detail?: string | null;
  action?: { label: string; icon?: React.ComponentProps<typeof Ionicons>["name"]; onPress(): void };
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const title = problemTitle(problem);
  return (
    <View style={styles.root}>
      <View style={styles.icon}>
        <Ionicons name={iconFor(problem)} size={30} color={theme.warningColor} />
      </View>
      <View style={styles.copy} accessibilityRole="alert">
        {title ? <Text style={styles.title}>{t(title)}</Text> : null}
        <Text style={title ? styles.text : styles.only}>{t(problem)}</Text>
        {detail ? <Text style={styles.text}>{detail}</Text> : null}
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Ionicons name={action.icon ?? "refresh"} size={18} color={theme.primary} />
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { alignItems: "center", gap: ms(13), paddingVertical: ms(26), paddingHorizontal: ms(12) },
    icon: {
      width: ms(66),
      height: ms(66),
      borderRadius: ms(33),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.warningBg,
    },
    copy: { alignItems: "center", gap: ms(5) },
    title: { fontSize: ms(18), lineHeight: ms(24), fontWeight: "800", color: theme.text, textAlign: "center" },
    text: { fontSize: ms(14), lineHeight: ms(20), color: theme.textSecondary, textAlign: "center" },
    only: { fontSize: ms(15), lineHeight: ms(21), color: theme.text, textAlign: "center" },
    button: {
      minHeight: ms(46),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(7),
      paddingHorizontal: ms(18),
      borderRadius: ms(15),
      backgroundColor: theme.inputBackground,
    },
    buttonText: { fontSize: ms(15), fontWeight: "700", color: theme.primary },
    pressed: { opacity: 0.75 },
  });
