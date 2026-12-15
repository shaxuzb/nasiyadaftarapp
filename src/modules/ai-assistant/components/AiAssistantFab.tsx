import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeyboardState } from "react-native-keyboard-controller";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";

import { useBottomSheet, useIsBottomSheetOpen } from "../../../bottom-sheet";
import { useTranslation } from "../../../i18n";
import { hapticTap } from "../../../utils/haptics";
import { useAiAvailability } from "../backend/useAiAvailability";
import { isAssistantConfigured } from "../config";
import { AI_COLORS } from "./AiVisuals";
import { getLiveMode, setLiveMode, useLiveMode } from "../live/liveAssistantStore";

const SIZE = 52;
const EDGE = 14;
/** The screens' own header: the button never covers it. */
const HEADER_ROOM = 64;
/** The bottom tab bar's height above the system inset (see the tab navigator). */
const TAB_BAR = 64;
const STORAGE_KEY = "ai-assistant.fab-position.v1";
/** Clear of a 62pt "+" button 16pt above the tab bar. */
const ABOVE_ADD = 80;
const SPRING = { damping: 20, stiffness: 220, mass: 0.6 } as const;

interface Saved {
  side: "left" | "right";
  /** 0 = top of the allowed band, 1 = bottom: the same place on any screen size. */
  ratio: number;
}

/** ratio -1: the first place, just above the screen's own "+" button. */
let saved: Saved = { side: "right", ratio: -1 };
let loaded = false;

/**
 * The assistant, on every screen. Drag it anywhere between the header and the
 * tab bar; let go and it settles on the nearer side. Everything moves on the
 * UI thread: dragging does not re-render React.
 */
export const AiAssistantFab = memo(function AiAssistantFab() {
  const { openSheet } = useBottomSheet();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The space it may move in, as laid out (a split screen or a tablet window
  // is not the device's size). Measured once and on every resize.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const { width, height } = area;
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width: w, height: h } = event.nativeEvent.layout;
    setArea((current) =>
      current.width === w && current.height === h
        ? current
        : { width: w, height: h },
    );
  }, []);
  const keyboardVisible = useKeyboardState((state) => state.isVisible);
  // Out of the way while the assistant (or any sheet) is open, and while typing.
  const sheetOpen = useIsBottomSheetOpen();
  const hidden = keyboardVisible || sheetOpen;
  // A live talk tucked away: the button breathes and brings it back.
  const live = useLiveMode() === "minimized";
  const ring = useSharedValue(0);
  // The chat needs the demo key; without it the button goes straight to
  // speaking a debt or payment, which the backend understands.
  const chat = isAssistantConfigured();
  const { voice } = useAiAvailability();

  const bounds = useMemo(() => {
    const minY = insets.top + HEADER_ROOM;
    const maxY = height - Math.max(insets.bottom, 8) - TAB_BAR - EDGE - SIZE;
    return {
      left: EDGE + insets.left,
      right: width - insets.right - EDGE - SIZE,
      minY,
      maxY: Math.max(minY, maxY),
    };
  }, [height, insets.bottom, insets.left, insets.right, insets.top, width]);

  const placeX = (side: Saved["side"]) =>
    side === "left" ? bounds.left : bounds.right;
  const placeY = (ratio: number) =>
    ratio < 0
      ? Math.max(bounds.minY, bounds.maxY - ABOVE_ADD)
      : bounds.minY + (bounds.maxY - bounds.minY) * ratio;

  const x = useSharedValue(placeX(saved.side));
  const y = useSharedValue(placeY(saved.ratio));
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const pressed = useSharedValue(0);
  const visible = useSharedValue(1);

  // A new size (rotation, split screen) or the saved place read from disk.
  useEffect(() => {
    if (!width) return undefined;
    let alive = true;
    const apply = () => {
      x.value = withTiming(placeX(saved.side), { duration: 180 });
      y.value = withTiming(placeY(saved.ratio), { duration: 180 });
    };
    apply();
    if (!loaded) {
      loaded = true;
      void AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
        if (!raw || !alive) return;
        try {
          const value = JSON.parse(raw) as Saved;
          if (
            (value.side === "left" || value.side === "right") &&
            value.ratio >= -1 &&
            value.ratio <= 1
          ) {
            saved = value;
            apply();
          }
        } catch {
          // A broken value: the default place.
        }
      });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds]);

  useEffect(() => {
    visible.value = withTiming(hidden ? 0 : 1, { duration: hidden ? 120 : 200 });
  }, [hidden, visible]);

  useEffect(() => {
    if (!live) {
      cancelAnimation(ring);
      ring.value = 0;
      return;
    }
    ring.value = 0;
    ring.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.out(Easing.quad) }), -1, false);
  }, [live, ring]);

  const open = useCallback(() => {
    hapticTap();
    if (getLiveMode() !== "off") setLiveMode("open");
    else if (chat) openSheet("aiAssistant", {});
    else openSheet("voiceEntry", {});
  }, [chat, openSheet]);

  const remember = useCallback(
    (side: Saved["side"], targetY: number) => {
      const span = bounds.maxY - bounds.minY;
      saved = { side, ratio: span > 0 ? (targetY - bounds.minY) / span : 0 };
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(saved)).catch(
        () => undefined,
      );
    },
    [bounds],
  );

  const gesture = useMemo(() => {
    const { left, right, minY, maxY } = bounds;
    const pan = Gesture.Pan()
      .minDistance(6)
      .onBegin(() => {
        startX.value = x.value;
        startY.value = y.value;
        pressed.value = withTiming(1, { duration: 120 });
      })
      .onUpdate((event) => {
        x.value = Math.min(
          right,
          Math.max(left, startX.value + event.translationX),
        );
        y.value = Math.min(
          maxY,
          Math.max(minY, startY.value + event.translationY),
        );
      })
      .onEnd((event) => {
        // A flick throws it to that side; otherwise the nearer one.
        const projected = x.value + event.velocityX * 0.15;
        const side =
          projected + SIZE / 2 < (left + right + SIZE) / 2 ? "left" : "right";
        const targetY = Math.min(
          maxY,
          Math.max(minY, y.value + event.velocityY * 0.05),
        );
        x.value = withSpring(side === "left" ? left : right, SPRING);
        y.value = withSpring(targetY, SPRING);
        scheduleOnRN(remember, side, targetY);
      })
      .onFinalize(() => {
        pressed.value = withTiming(0, { duration: 160 });
      });
    const tap = Gesture.Tap()
      .maxDuration(400)
      .onBegin(() => {
        pressed.value = withTiming(1, { duration: 80 });
      })
      .onEnd((_event, success) => {
        if (success) scheduleOnRN(open);
      })
      .onFinalize(() => {
        pressed.value = withTiming(0, { duration: 140 });
      });
    return Gesture.Exclusive(pan, tap);
  }, [bounds, open, pressed, remember, startX, startY, x, y]);

  const style = useAnimatedStyle(() => ({
    opacity: visible.value,
    transform: [
      { translateX: x.value },
      { translateY: y.value },
      { scale: (0.85 + 0.15 * visible.value) * (1 + 0.08 * pressed.value) },
    ],
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 0.7 * (1 - ring.value),
    transform: [{ scale: 1 + 0.55 * ring.value }],
  }));

  if (!chat && !voice) return null;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="box-none"
      onLayout={onLayout}
    >
      {width ? (
        <GestureDetector gesture={gesture}>
          <Animated.View
            accessible
            accessibilityRole="button"
            accessibilityLabel={t(live ? "ai.live.resume" : "ai.sheet.title")}
            accessibilityHint={t("ai.fab.hint")}
            accessibilityActions={[{ name: "activate" }]}
            onAccessibilityAction={open}
            pointerEvents={hidden ? "none" : "auto"}
            style={[styles.fab, live && styles.fabLive, style]}
          >
            {live ? <Animated.View pointerEvents="none" style={[styles.ring, ringStyle]} /> : null}
            <Ionicons name={live ? "mic" : "sparkles"} size={23} color={AI_COLORS.cyan} />
            {live ? <View pointerEvents="none" style={styles.liveDot} /> : null}
          </Animated.View>
        </GestureDetector>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  fab: {
    position: "absolute",
    left: 0,
    top: 0,
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: AI_COLORS.navy,
    borderWidth: 1,
    borderColor: "rgba(34, 211, 238, 0.35)",
    boxShadow: "0px 6px 16px rgba(9, 24, 51, 0.32)",
    zIndex: 50,
    elevation: 8,
  },
  fabLive: { borderColor: AI_COLORS.cyan, borderWidth: 1.5 },
  ring: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: 2,
    borderColor: AI_COLORS.cyan,
  },
  liveDot: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: "#22C55E",
    borderWidth: 2,
    borderColor: AI_COLORS.navy,
  },
});
