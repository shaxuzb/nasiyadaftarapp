import React, { memo } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { AI_COLORS } from "../components/AiVisuals";

/** One way into the assistant: what it does and what comes of it. */
export const AiActionCard = memo(function AiActionCard({
  icon = "sparkles",
  title,
  hint,
  onPress,
  style,
}: {
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  hint: string;
  onPress(): void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      <Ionicons name={icon} size={22} color={AI_COLORS.cyan} />
      <View style={styles.copy}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <Text style={styles.hint} numberOfLines={2}>{hint}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
    </Pressable>
  );
});

// The logo's navy in both themes, like the assistant's own button.
const styles = StyleSheet.create({
  card: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: AI_COLORS.navy,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  hint: { fontSize: 13, color: "#C5D3E8", marginTop: 1 },
  pressed: { opacity: 0.8 },
});
