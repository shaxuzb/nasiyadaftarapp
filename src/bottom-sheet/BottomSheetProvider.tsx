import React, {
  ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BottomSheetBackdrop,
  BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSheetFrameStyle } from "../hooks/useSheetFrameStyle";
import { useDismissOnAppLock } from "../modules/pin-auth/hooks/useDismissOnAppLock";
import { requireServer, SERVER_ONLY_SHEETS } from "../modules/offline/state/connectionNotice";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  KeyboardController,
  useKeyboardState,
} from "react-native-keyboard-controller";

import { ConfirmDialogProvider } from "../context/ConfirmDialogContext";
import { useTheme } from "../hooks/useTheme";
import { BottomSheetContext, BottomSheetOpenContext } from "./context";
import { registerBackHandler } from "./backHandlerRegistry";
import { sheetRegistry } from "./registry";
import { AndroidSheetKeyboardBridge } from "./AndroidSheetKeyboardBridge";
import { useBottomSheetBackHandler } from "./useBottomSheetBackHandler";
import {
  ActiveSheetEntry,
  BottomSheetContextValue,
  SheetPropsMap,
  SheetType,
} from "./types";

function isSamePayload(
  active: ActiveSheetEntry | null,
  type: SheetType,
  props: SheetPropsMap[SheetType],
) {
  if (!active || active.type !== type) return false;

  try {
    return JSON.stringify(active.props) === JSON.stringify(props);
  } catch {
    return false;
  }
}

function SheetPassthrough({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function BottomSheetProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const sheetFrame = useSheetFrameStyle();
  const modalRef = useRef<BottomSheetModal>(null);
  const [activeEntry, setActiveEntry] = useState<ActiveSheetEntry | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [dismissLocked, setLocked] = useState(false);
  // Only whether it is up: the whole state changes on every keyboard frame,
  // and re-rendered the provider and the open sheet with it.
  const isKeyboardVisible = useKeyboardState((state) => state.isVisible);
  const dismissLockedRef = useRef(false);
  const setDismissLocked = useCallback((locked: boolean) => {
    dismissLockedRef.current = locked;
    setLocked(locked);
  }, []);
  const afterDismissRef = useRef<(() => void) | undefined>(undefined);
  const openRequestRef = useRef(0);
  // Whether present() has been called on the sheet that is mounted now. It is
  // mounted a frame before it is presented, and until then it must not be
  // told to dismiss: the library would mark it "dismissing" with nothing to
  // animate away, and then refuse to draw it.
  const presentedRef = useRef(false);

  // The PIN screen has taken over: drop the sheet, whatever it was doing. A
  // sheet still waiting to open is cancelled too, and nothing is run "after
  // dismiss", since the user did not finish anything.
  useDismissOnAppLock(() => {
    openRequestRef.current += 1;
    afterDismissRef.current = undefined;
    setDismissLocked(false);
    if (presentedRef.current) {
      modalRef.current?.dismiss();
    } else {
      // Mounted but not presented yet: take it away instead. Clearing the
      // entry also cancels the frame that was about to present it.
      setActiveEntry(null);
      setIsOpen(false);
    }
  });

  const closeSheet = useCallback((afterDismiss?: () => void) => {
    if (dismissLockedRef.current) return;
    afterDismissRef.current = afterDismiss;
    void KeyboardController.dismiss();
    modalRef.current?.dismiss();
  }, []);

  // Read at call time, so openSheet never changes: a new one on every open
  // and close re-rendered every screen holding it, mid-animation.
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const activeEntryRef = useRef(activeEntry);
  activeEntryRef.current = activeEntry;

  const openSheetRef = useRef<BottomSheetContextValue["openSheet"] | null>(null);
  const openSheet = useCallback(
    <T extends SheetType>(type: T, props: SheetPropsMap[T]) => {
      if (dismissLockedRef.current) return;
      // A sheet that needs the server explains why instead, while it cannot be
      // used; checked again and back, it opens as asked.
      if (SERVER_ONLY_SHEETS.has(type) && !requireServer(() => openSheetRef.current?.(type, props))) return;
      if (
        isOpenRef.current &&
        isSamePayload(activeEntryRef.current, type, props as SheetPropsMap[SheetType])
      ) {
        return;
      }

      // Dismiss any search keyboard before mounting the sheet's keyboard listeners.
      const request = ++openRequestRef.current;
      const activateSheet = () => {
        if (request !== openRequestRef.current) return;
        setDismissLocked(false);
        afterDismissRef.current = undefined;
        setActiveEntry({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type,
          props: props as SheetPropsMap[SheetType],
        });
      };

      if (sheetRegistry[type].dismissKeyboardOnOpen === false) {
        requestAnimationFrame(activateSheet);
        return;
      }

      void KeyboardController.dismiss().then(activateSheet);
    },
    [setDismissLocked],
  );
  openSheetRef.current = openSheet;

  useEffect(() => {
    presentedRef.current = false;
    if (!activeEntry) return;
    // Present only after React has committed the modal ref and its providers.
    const frame = requestAnimationFrame(() => {
      presentedRef.current = true;
      modalRef.current?.present();
    });
    return () => cancelAnimationFrame(frame);
  }, [activeEntry]);

  useEffect(
    () => () => {
      openRequestRef.current += 1;
    },
    [],
  );

  // While the keyboard is up, a backdrop press only puts the keyboard away and
  // leaves the sheet open.
  //
  // Two reasons. The obvious one is that dismissing a half-filled form on the
  // first tap outside a field is hostile. The other is that the backdrop's tap
  // gesture also fired during a keyboard change — switching from the amount
  // field (number pad) to the note field (text keyboard) closed the sheet
  // outright, even though the press had landed on the note field. Ignoring
  // backdrop presses while the keyboard is on screen removes that whole window.
  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior={dismissLocked || isKeyboardVisible ? "none" : "close"}
        onPress={
          isKeyboardVisible
            ? () => {
                void KeyboardController.dismiss();
              }
            : undefined
        }
        opacity={0.45}
      />
    ),
    [dismissLocked, isKeyboardVisible],
  );

  const handleChange = useCallback((index: number) => {
    setIsOpen(index >= 0);
  }, []);

  const handleDismiss = useCallback((entryId: string) => {
    // A sheet can report being dismissed again as it is taken off the screen.
    // By then the next one may be open, and that report must not close it.
    if (activeEntryRef.current?.id !== entryId) return;
    activeEntryRef.current = null;
    void KeyboardController.dismiss();
    setIsOpen(false);
    setActiveEntry(null);
    setDismissLocked(false);
    const afterDismiss = afterDismissRef.current;
    afterDismissRef.current = undefined;
    afterDismiss?.();
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    return registerBackHandler(() => {
      closeSheet();
      return true;
    });
  }, [closeSheet, isOpen]);

  // Register while the modal is open so Android consumes back before the
  // navigation container can pop the current screen.
  useBottomSheetBackHandler(isOpen, closeSheet);

  const contextValue = useMemo<BottomSheetContextValue>(
    () => ({ openSheet, closeSheet }),
    [closeSheet, openSheet],
  );

  const activeDefinition = activeEntry ? sheetRegistry[activeEntry.type] : null;
  const ActiveComponent = activeDefinition?.component;
  const ActiveProvider = activeDefinition?.provider ?? SheetPassthrough;

  return (
    <BottomSheetOpenContext.Provider value={isOpen}>
      <BottomSheetContext.Provider value={contextValue}>
        {children}
        {activeEntry && activeDefinition && ActiveComponent ? (
          <ActiveProvider
            key={activeEntry.id}
            props={activeEntry.props as never}
            openSheet={openSheet}
            closeSheet={closeSheet}
            setDismissLocked={setDismissLocked}
          >
            <BottomSheetModal
              ref={modalRef}
              // A centred column on a tablet, like the screen behind it.
              style={sheetFrame}
              index={0}
              snapPoints={activeDefinition.snapPoints}
              enableDynamicSizing={activeDefinition.enableDynamicSizing ?? false}
              stackBehavior={activeDefinition.stackBehavior ?? "switch"}
              maxDynamicContentSize={Math.max(1, height - insets.top - 16)}
              enablePanDownToClose={
                !dismissLocked && (activeDefinition.enablePanDownToClose ?? true)
              }
              enableHandlePanningGesture={!dismissLocked}
              // Not tied to the dismiss lock. The library renders the content
              // inside a different wrapper component depending on this flag, so
              // flipping it while a sheet is open remounts the sheet: whatever
              // the user had chosen is reset and its "saving" state is lost in
              // the middle of the request. A locked sheet still cannot be
              // closed: pan-to-close above is what the lock turns off.
              enableContentPanningGesture={activeEntry.type !== "transaction"}
              // Keep the sheet anchored above the keyboard instead of expanding it
              // to the whole screen. This matches the native messaging UX.
              keyboardBehavior="interactive"
              keyboardBlurBehavior="restore"
              // The app uses edge-to-edge on Android, where adjustResize behaves
              // like adjustNothing. Let the sheet apply the keyboard offset itself.
              android_keyboardInputMode="adjustPan"
              enableBlurKeyboardOnGesture
              topInset={insets.top}
              onChange={handleChange}
              onDismiss={() => handleDismiss(activeEntry.id)}
              backdropComponent={renderBackdrop}
              backgroundStyle={{ backgroundColor: theme.surface, borderRadius: 26 }}
              handleIndicatorStyle={{ width: 40, backgroundColor: `${theme.textMuted}66` }}
            >
              {activeDefinition.keyboardHandling === "self" ? null : (
                <AndroidSheetKeyboardBridge />
              )}
              <ConfirmDialogProvider>
                <BottomSheetContext.Provider value={contextValue}>
                  {activeDefinition.enableDynamicSizing ? (
                    <ActiveComponent
                      closeSheet={closeSheet}
                      setDismissLocked={setDismissLocked}
                      openSheet={openSheet}
                      props={activeEntry.props as never}
                    />
                  ) : (
                    <View
                      style={[styles.container, { paddingBottom: insets.bottom }]}
                    >
                      <ActiveComponent
                        closeSheet={closeSheet}
                        setDismissLocked={setDismissLocked}
                        openSheet={openSheet}
                        props={activeEntry.props as never}
                      />
                    </View>
                  )}
                </BottomSheetContext.Provider>
              </ConfirmDialogProvider>
            </BottomSheetModal>
          </ActiveProvider>
        ) : null}
      </BottomSheetContext.Provider>
    </BottomSheetOpenContext.Provider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
