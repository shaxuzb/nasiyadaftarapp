import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { palette } from "../../../theme/colors";

/** The assistant's colours: the logo's navy and cyan, the same in both themes. */
export const AI_COLORS = {
  navy: palette.navy900,
  cyan: palette.cyan400,
} as const;

export function AiMark({ size = 40, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[
        styles.mark,
        { width: size, height: size, borderRadius: Math.round(size * 0.32) },
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Ionicons name="sparkles" size={Math.round(size * 0.5)} color={AI_COLORS.cyan} />
    </View>
  );
}

/** Loudness bars, newest on the right. */
export function VoiceWave({
  levels,
  color,
  idleColor,
  height = 56,
  barWidth = 5,
}: {
  levels: number[];
  color: string;
  idleColor: string;
  height?: number;
  barWidth?: number;
}) {
  return (
    <View style={[styles.wave, { height }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {levels.map((level, index) => (
        <View
          key={index}
          style={{
            width: barWidth,
            borderRadius: barWidth / 2,
            height: Math.max(barWidth, Math.round(level * height)),
            backgroundColor: level > 0.04 ? color : idleColor,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    backgroundColor: AI_COLORS.navy,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(34, 211, 238, 0.25)",
  },
  wave: { flexDirection: "row", alignItems: "center", gap: 4 },
});

/** "0:07" */
export function formatSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
