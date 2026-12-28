import React, { memo, useCallback } from "react";
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_IN = { duration: 90, reduceMotion: ReduceMotion.System } as const;
const PRESS_OUT = { duration: 160, reduceMotion: ReduceMotion.System } as const;

interface Props extends Omit<PressableProps, "style"> {
  style?: StyleProp<ViewStyle>;
  /** How small it gets under the finger. A big card needs less than a button. */
  scaleTo?: number;
}

/**
 * A button that gives a little under the finger. The press runs on the UI
 * thread and never re-renders the button, so it stays smooth in a long list
 * and while the app is busy.
 */
export const PressableScale = memo(function PressableScale({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...rest
}: Props) {
  const pressed = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - pressed.get() * (1 - scaleTo) }],
  }));

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      pressed.set(withTiming(1, PRESS_IN));
      onPressIn?.(event);
    },
    [onPressIn, pressed],
  );
  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      pressed.set(withTiming(0, PRESS_OUT));
      onPressOut?.(event);
    },
    [onPressOut, pressed],
  );

  return (
    <AnimatedPressable
      {...rest}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[style, animatedStyle]}
    />
  );
});
