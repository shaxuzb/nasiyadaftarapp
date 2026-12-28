import { useEffect } from "react";
import { Keyboard, Platform } from "react-native";
import { KEYBOARD_STATUS, useBottomSheetInternal } from "@gorhom/bottom-sheet";
import {
  runOnUI,
  useAnimatedReaction,
  useSharedValue,
} from "react-native-reanimated";
import {
  KeyboardController,
  useGenericKeyboardHandler,
} from "react-native-keyboard-controller";

/**
 * Keeps a sheet's focused input above the keyboard on Android.
 *
 * The sheet learns about the keyboard from React Native's JS keyboard events,
 * which on edge-to-edge Android are unreliable: the first one can report a
 * height of 0, it can arrive before the input's focus (and is then parked),
 * and none arrives at all when the keyboard was already up — the sheet opened
 * from another window, or came back to while the input kept its focus. The
 * input then stays behind the keyboard.
 *
 * This bridge takes the keyboard's real height from the native insets
 * (react-native-keyboard-controller) and, while an input of this sheet is
 * focused, makes the sheet's keyboard state agree with it: a missing "shown"
 * is supplied and a short height corrected. It never touches a hidden
 * keyboard, an input of another sheet, or iOS. Mounted once for every sheet
 * by the BottomSheetProvider; sheets outside it mount it themselves.
 */
export function AndroidSheetKeyboardBridge() {
  const android = Platform.OS === "android";
  const { animatedKeyboardState } = useBottomSheetInternal();
  const nativeHeight = useSharedValue(0);

  useEffect(() => {
    if (!android) return undefined;

    const setHeightOnUI = (height: number) => {
      runOnUI((nextHeight: number) => {
        "worklet";
        nativeHeight.value = nextHeight;
      })(height);
    };

    // A fallback for devices whose native events start late: the JS event's
    // own height, or what the controller measured, whichever is real.
    const showSubscription = Keyboard.addListener(
      "keyboardDidShow",
      (event) => {
        const eventHeight = event.endCoordinates?.height ?? 0;
        const controllerHeight = KeyboardController.state().height;
        const height = Math.max(eventHeight, controllerHeight);
        if (height > 0) setHeightOnUI(height);
      },
    );
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      setHeightOnUI(0);
    });

    // Already up when the sheet opened: no event will say so.
    if (KeyboardController.isVisible()) {
      const height = KeyboardController.state().height;
      if (height > 0) setHeightOnUI(height);
    }

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, [android, nativeHeight]);

  // onStart already carries where the keyboard is going, so the sheet moves
  // once, with the keyboard, instead of chasing it frame by frame.
  useGenericKeyboardHandler(
    {
      onStart: (event) => {
        "worklet";
        nativeHeight.value = event.height;
      },
      onMove: (event) => {
        "worklet";
        // Only if onStart had no height to give (some IMEs).
        if (nativeHeight.value === 0 && event.height > 0) {
          nativeHeight.value = event.height;
        }
      },
      onEnd: (event) => {
        "worklet";
        nativeHeight.value = event.height;
      },
    },
    [nativeHeight],
  );

  useAnimatedReaction(
    () => ({
      native: nativeHeight.value,
      keyboard: animatedKeyboardState.get(),
    }),
    ({ native, keyboard }, previous) => {
      if (!android || !keyboard.target || !Number.isFinite(native)) return;
      // Only news from the keyboard itself (a new height) or a newly focused
      // input may change the status. The sheet's own JS events race the native
      // ones: a "hidden" can land while the native height still reads "up",
      // and must not be undone.
      const keyboardMoved = !previous || previous.native !== native;
      const newlyFocused = !previous || previous.keyboard.target !== keyboard.target;

      if (native <= 0) {
        // Gone natively, but the sheet still thinks it is up: its "hidden"
        // was lost. Let it come back down.
        if (keyboardMoved && previous && keyboard.status === KEYBOARD_STATUS.SHOWN) {
          animatedKeyboardState.set((state) => ({
            ...state,
            status: KEYBOARD_STATUS.HIDDEN,
          }));
        }
        return;
      }

      if (keyboard.status === KEYBOARD_STATUS.SHOWN) {
        // Shown, but measured short (Android's first event says 0).
        if (keyboard.height < native) {
          animatedKeyboardState.set((state) => ({ ...state, height: native }));
        }
        return;
      }

      // This sheet's input has the focus and the keyboard just came up, yet
      // the sheet was never told: its event was lost. Say it now.
      if (!keyboardMoved && !newlyFocused) return;
      animatedKeyboardState.set((state) => ({
        ...state,
        status: KEYBOARD_STATUS.SHOWN,
        height: native,
        duration: state.duration || 250,
        easing: state.easing || "keyboard",
      }));
    },
    [android, animatedKeyboardState, nativeHeight],
  );

  return null;
}
