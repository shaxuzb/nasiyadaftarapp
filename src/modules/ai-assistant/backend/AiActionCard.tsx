import React, { memo } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { PressableScale } from "../../../components/motion";
import { useTheme } from "../../../hooks/useTheme";
import { AiMark } from "../components/AiVisuals";
import { ms } from "../../../theme/scale";

/** One way into the assistant: what it does and what comes of it. */
export const AiActionCard = memo(function AiActionCard({
  title,
  hint,
  onPress,
  style,
}: {
  title: string;
  hint: string;
  onPress(): void;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      scaleTo={0.985}
      style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }, style]}
    >
      <AiMark size={42} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>{title}</Text>
        <Text style={[styles.hint, { color: theme.textSecondary }]} numberOfLines={2}>{hint}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  card: {
    minHeight: ms(61),
    flexDirection: "row",
    alignItems: "center",
    gap: ms(11),
    paddingHorizontal: ms(12),
    paddingVertical: ms(9),
    borderRadius: ms(18),
    borderCurve: "continuous",
    borderWidth: 1,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: ms(16), lineHeight: ms(21), fontWeight: "700" },
  hint: { fontSize: ms(14), lineHeight: ms(19), marginTop: ms(1) },
});
