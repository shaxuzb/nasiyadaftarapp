import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useTheme } from "../../../hooks/useTheme";
import type { AppTheme } from "../../../types";
import { useMoney } from "../../currency/hooks/useMoney";
import type { VoiceClient } from "../backend/aiContract";
import { ms } from "../../../theme/scale";

/** How the assistant took what was said, under the words themselves. */
export function Understood({ text }: { text: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (!text) return null;
  return (
    <View style={styles.understood}>
      <Ionicons name="sparkles" size={14} color={theme.primary} style={styles.sign} />
      <Text style={styles.understoodText}>{text}</Text>
    </View>
  );
}

/** What the assistant asks back; the customers it may be are the answers. */
export function VoiceQuestion({
  text,
  candidates = [],
  disabled,
  onPick,
}: {
  text: string;
  candidates?: VoiceClient[];
  disabled?: boolean;
  onPick?(client: VoiceClient): void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const money = useMoney();
  return (
    <View style={styles.question}>
      <View style={styles.ask} accessibilityRole="alert">
        <Ionicons name="help-circle" size={21} color={theme.primary} />
        <Text style={styles.askText}>{text}</Text>
      </View>
      {onPick
        ? candidates.map((client) => (
            <Pressable
              key={client.id}
              accessibilityRole="button"
              disabled={disabled}
              onPress={() => onPick(client)}
              style={({ pressed }) => [styles.answer, pressed && styles.pressed]}
            >
              <Text style={styles.name} numberOfLines={1}>{client.fullName}</Text>
              <Text style={styles.balance} numberOfLines={1}>{money.formatBalance(client.currentBalance)}</Text>
            </Pressable>
          ))
        : null}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    understood: { flexDirection: "row", alignItems: "flex-start", gap: ms(5), marginTop: ms(5) },
    sign: { marginTop: ms(2) },
    understoodText: { flex: 1, fontSize: ms(13.5), lineHeight: ms(18), fontWeight: "600", color: theme.text },
    question: { gap: ms(7), padding: ms(11), borderRadius: ms(14), borderWidth: 1, borderColor: theme.primary, backgroundColor: theme.surface },
    ask: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    askText: { flex: 1, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700", color: theme.text },
    answer: {
      minHeight: ms(44),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      paddingHorizontal: ms(12),
      borderRadius: ms(12),
      backgroundColor: theme.primaryLight,
    },
    name: { flex: 1, fontSize: ms(15), fontWeight: "700", color: theme.primary },
    balance: { maxWidth: "45%", fontSize: ms(13), fontWeight: "600", color: theme.textSecondary, fontVariant: ["tabular-nums"] },
    pressed: { opacity: 0.75 },
  });
