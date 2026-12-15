import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "../../../hooks/useTheme";
import type { AppTheme } from "../../../types";

/** Something to check or try again: one sentence, at most one button. */
export function NoticeStrip({
  title,
  text,
  action,
}: {
  title?: string;
  text: string;
  action?: { label: string; onPress(): void };
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.box}>
      <Ionicons name="alert-circle-outline" size={19} color={theme.warningColor} />
      <View style={styles.copy} accessibilityRole="alert">
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{text}</Text>
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          hitSlop={4}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    box: {
      minHeight: 48,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      paddingVertical: 8,
      paddingLeft: 12,
      paddingRight: 8,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.warningColor,
      backgroundColor: theme.inputBackground,
    },
    copy: { flex: 1, minWidth: 0 },
    title: { fontSize: 14, fontWeight: "700", color: theme.text, marginBottom: 2 },
    text: { fontSize: 13, lineHeight: 18, color: theme.text },
    action: {
      minHeight: 40,
      maxWidth: "42%",
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: theme.primaryLight,
    },
    actionText: { fontSize: 13, fontWeight: "700", color: theme.primary, textAlign: "center" },
    pressed: { opacity: 0.75 },
  });
