import React, { memo, useEffect, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";

/** Blocks of one screen follow each other by this much. */
const STEP_MS = 45;
const DURATION_MS = 240;
const OFFSET_Y = 10;

interface Props {
  children: ReactNode;
  /** Its place among the blocks appearing together: 0, 1, 2… */
  order?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * A block that fades in and settles as its screen opens. For the few blocks of
 * a page, not for the rows of a list: those are recycled while scrolling.
 *
 * Driven by a shared value rather than an `entering` layout animation: those can
 * stop short when the block re-renders mid-way and leave it shifted down.
 */
export const Appear = memo(function Appear({ children, order = 0, style }: Props) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      Math.min(order, 6) * STEP_MS,
      withTiming(1, {
        duration: DURATION_MS,
        easing: Easing.out(Easing.cubic),
        reduceMotion: ReduceMotion.System,
      }),
    );
    // Runs once, when the block mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * OFFSET_Y }],
  }));

  return <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>;
});
