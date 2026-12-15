import React from "react";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { useReanimatedKeyboardAnimation } from "react-native-keyboard-controller";

/**
 * Keeps the chat's input bar right on top of the keyboard.
 *
 * It grows with the keyboard frame by frame on the UI thread, from the native
 * keyboard insets, so it never misses a keyboard (first focus, coming back
 * from another window, switching apps) the way the sheet's own JS keyboard
 * events can on Android. The sheet already keeps room for the navigation bar
 * (bottomInset), which the keyboard covers: that part is not added again.
 */
export function KeyboardSpacer({ bottomInset }: { bottomInset: number }) {
  const { height } = useReanimatedKeyboardAnimation();
  const style = useAnimatedStyle(() => ({
    height: Math.max(0, Math.abs(height.value) - bottomInset),
  }));
  return <Animated.View style={style} />;
}
