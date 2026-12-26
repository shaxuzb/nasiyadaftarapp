import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { palette } from "../../../theme/colors";
import { ms } from "../../../theme/scale";

/** The assistant's colours: a deep navy and the logo's cyan, the same in both themes. */
export const AI_COLORS = {
  navy: "#061D40",
  cyan: palette.cyan400,
} as const;

/** The logo's cyan to green, with how tall each bar stands. */
export const AI_BARS = [
  { color: "#09DCE7", share: 0.28 },
  { color: "#4CE3C0", share: 0.52 },
  { color: "#71E7A8", share: 0.38 },
  { color: "#A8F17C", share: 0.6 },
] as const;

/** The assistant's sign: a voice in the logo's colours. */
export function AiBars({ size = 40 }: { size?: number }) {
  const width = Math.max(2.5, size * 0.085);
  return (
    <View style={[styles.bars, { gap: width * 0.75 }]}>
      {AI_BARS.map(({ color, share }) => (
        <View
          key={color}
          style={{ width, height: Math.round(size * share), borderRadius: width / 2, backgroundColor: color }}
        />
      ))}
    </View>
  );
}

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
      <AiBars size={size} />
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
  },
  bars: { flexDirection: "row", alignItems: "center" },
  wave: { flexDirection: "row", alignItems: "center", gap: ms(4) },
});

/** "0:07" */
export function formatSeconds(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
