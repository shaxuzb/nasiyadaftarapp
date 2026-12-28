import React, { memo, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { Pulse } from "../../../components/motion/Pulse";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { ms } from "../../../theme/scale";
import { AI_BARS, AI_COLORS, formatSeconds } from "./AiVisuals";

/** One of the logo's bars, rising and falling a beat after the one before. */
const LiveBar = memo(function LiveBar({ color, share, size, index }: { color: string; share: number; size: number; index: number }) {
  const scale = useSharedValue(0.55);
  useEffect(() => {
    scale.set(
      withDelay(index * 140, withRepeat(withTiming(1.25, { duration: 520 }), -1, true, undefined, ReduceMotion.System)),
    );
    return () => cancelAnimation(scale);
  }, [index, scale]);
  const animated = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.get() }] }));
  const width = Math.max(2.5, size * 0.085);
  return (
    <Animated.View
      style={[{ width, height: Math.round(size * share), borderRadius: width / 2, backgroundColor: color }, animated]}
    />
  );
});

/**
 * The assistant at work: its own sign, moving. With `level` (how loud the
 * voice is, 0..1) the halo follows the speaker; without it, it breathes.
 */
export const AiOrb = memo(function AiOrb({ size = 72, level }: { size?: number; level?: number }) {
  const halo = useSharedValue(0);
  const listening = level !== undefined;
  useEffect(() => {
    if (listening) return undefined;
    halo.set(withRepeat(withTiming(1, { duration: 1100 }), -1, true, undefined, ReduceMotion.System));
    return () => cancelAnimation(halo);
  }, [halo, listening]);
  useEffect(() => {
    if (level !== undefined) halo.set(withTiming(Math.min(1, level * 1.6), { duration: 110 }));
  }, [halo, level]);
  const outer = useAnimatedStyle(() => ({ opacity: 0.1 + halo.get() * 0.12, transform: [{ scale: 1 + halo.get() * 0.16 }] }));
  const inner = useAnimatedStyle(() => ({ opacity: 0.16 + halo.get() * 0.14, transform: [{ scale: 1 + halo.get() * 0.08 }] }));
  const ring = (grow: number) => {
    const side = Math.round(size * grow);
    return { position: "absolute" as const, width: side, height: side, borderRadius: side / 2, backgroundColor: AI_COLORS.cyan };
  };
  const box = Math.round(size * 1.75);
  return (
    <View
      style={[styles.center, { width: box, height: box }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[ring(1.5), outer]} />
      <Animated.View style={[ring(1.25), inner]} />
      <View style={[styles.center, styles.core, { width: size, height: size, borderRadius: size / 2 }]}>
        {AI_BARS.map((bar, index) => (
          <LiveBar key={bar.color} {...bar} size={size} index={index} />
        ))}
      </View>
    </View>
  );
});

/** Whole seconds since this came on screen. */
function useElapsed(): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  return seconds;
}

/**
 * What is happening while the assistant works, step by step. The steps are
 * real ones: each is ticked when the server or the phone has finished it, and
 * no percentage is made up.
 */
export function AiProgress({
  title,
  steps,
  current,
  hint,
  slowAfter,
  children,
}: {
  title: string;
  steps: string[];
  /** Index of the step under way; those before it are done. */
  current: number;
  hint?: string;
  /** Seconds after which it is admitted that this one is slow. */
  slowAfter?: number;
  children?: React.ReactNode;
}) {
  const theme = useTheme();
  const themed = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const seconds = useElapsed();
  const line = slowAfter !== undefined && seconds >= slowAfter ? t("ai.progress.slow") : hint;
  return (
    <View style={themed.root}>
      <AiOrb />
      <View style={themed.head}>
        <Text style={themed.title}>{title}</Text>
        <View style={themed.timeRow}>
          <Text style={themed.time}>{formatSeconds(seconds)}</Text>
          {line ? <Text style={themed.hint}>{line}</Text> : null}
        </View>
      </View>
      <View style={themed.steps} accessibilityLiveRegion="polite" accessibilityLabel={steps[current]}>
        {steps.map((label, index) => {
          const done = index < current;
          const now = index === current;
          return (
            <View key={label} style={themed.step}>
              {index > 0 ? <View style={[themed.rail, index <= current && themed.railDone]} /> : null}
              {done ? (
                <View style={[themed.dot, themed.dotDone]}>
                  <Ionicons name="checkmark" size={14} color={theme.paymentColor} />
                </View>
              ) : now ? (
                <View style={[themed.dot, themed.dotNow]}>
                  <Pulse style={themed.dotCore}>{null}</Pulse>
                </View>
              ) : (
                <View style={[themed.dot, themed.dotNext]} />
              )}
              <Text style={[themed.label, now && themed.labelNow, !now && !done && themed.labelNext]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {children}
    </View>
  );
}

/** The same news on one line, for a form with no room to spare. */
export function AiProgressLine({ label }: { label: string }) {
  const theme = useTheme();
  const themed = useMemo(() => createStyles(theme), [theme]);
  const seconds = useElapsed();
  return (
    <View style={themed.line} accessibilityLiveRegion="polite">
      <AiOrb size={26} />
      <Text style={themed.lineText} numberOfLines={2}>{label}</Text>
      <Text style={themed.time}>{formatSeconds(seconds)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  core: { flexDirection: "row", gap: ms(4), backgroundColor: AI_COLORS.navy },
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    root: { alignItems: "center", gap: ms(14), paddingTop: ms(4) },
    head: { alignItems: "center", gap: ms(5) },
    title: { fontSize: ms(18), lineHeight: ms(24), fontWeight: "800", color: theme.text, textAlign: "center" },
    timeRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: ms(8) },
    time: { fontSize: ms(13), fontWeight: "700", color: theme.primary, fontVariant: ["tabular-nums"] },
    hint: { flexShrink: 1, fontSize: ms(13), lineHeight: ms(18), color: theme.textSecondary, textAlign: "center" },
    steps: {
      alignSelf: "stretch",
      paddingHorizontal: ms(14),
      paddingVertical: ms(6),
      borderRadius: ms(18),
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    step: { minHeight: ms(44), flexDirection: "row", alignItems: "center", gap: ms(11) },
    // Joins this dot to the one above it.
    rail: { position: "absolute", left: ms(11), top: -ms(10), width: 2, height: ms(20), backgroundColor: theme.border },
    railDone: { backgroundColor: theme.paymentColor },
    dot: { width: ms(24), height: ms(24), borderRadius: ms(12), alignItems: "center", justifyContent: "center" },
    dotDone: { backgroundColor: theme.paymentBg },
    dotNow: { borderWidth: 2, borderColor: theme.primary, backgroundColor: theme.surface },
    dotCore: { width: ms(10), height: ms(10), borderRadius: ms(5), backgroundColor: theme.primary },
    dotNext: { borderWidth: 2, borderColor: theme.border, backgroundColor: theme.surface },
    label: { flex: 1, fontSize: ms(15), lineHeight: ms(20), color: theme.text },
    labelNow: { fontWeight: "700" },
    labelNext: { color: theme.textSecondary },
    line: { flexDirection: "row", alignItems: "center", gap: ms(7) },
    lineText: { flex: 1, fontSize: ms(14), lineHeight: ms(19), fontWeight: "700", color: theme.text },
  });
