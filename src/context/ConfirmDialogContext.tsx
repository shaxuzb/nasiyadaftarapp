import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";

import { useTheme } from "../hooks/useTheme";
import { useDismissOnAppLock } from "../modules/pin-auth/hooks/useDismissOnAppLock";
import { radius, spacing, typography } from "../theme";
import { useTranslation } from "../i18n";
import { ms } from "../theme/scale";

type ConfirmVariant = "default" | "danger";

interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: ConfirmVariant;
  /** Only the confirm button: a notice to read, not a question. */
  hideCancel?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  visible: boolean;
}

interface ConfirmDialogContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmDialogContext = createContext<ConfirmDialogContextValue | undefined>(
  undefined,
);

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const resolverRef = useRef<((value: boolean) => void) | null>(null);
  const [dialog, setDialog] = useState<ConfirmState>({
    visible: false,
    title: "",
    message: "",
    confirmText: "",
    cancelText: "",
    variant: "default",
  });

  const closeWith = useCallback((value: boolean) => {
    setDialog((prev) => ({ ...prev, visible: false }));
    resolverRef.current?.(value);
    resolverRef.current = null;
  }, []);

  // A question left open when the app locks is answered "no": nothing was
  // confirmed, and the dialog must not sit on top of the PIN screen.
  useDismissOnAppLock(() => {
    if (resolverRef.current) closeWith(false);
  });

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setDialog({
        visible: true,
        title: options.title,
        message: options.message,
        confirmText: options.confirmText ?? t("common.confirm"),
        cancelText: options.cancelText ?? t("common.cancel"),
        variant: options.variant ?? "default",
        hideCancel: options.hideCancel === true,
      });
    });
    // The default button labels follow the language in use.
  }, [t]);

  const value = useMemo<ConfirmDialogContextValue>(
    () => ({ confirm }),
    [confirm],
  );

  const danger = dialog.variant === "danger";

  return (
    <ConfirmDialogContext.Provider value={value}>
      {children}
      <Modal
        visible={dialog.visible}
        transparent
        animationType="fade"
        presentationStyle="overFullScreen"
        onRequestClose={() => closeWith(false)}
      >
        <View style={styles.backdrop}>
          <Animated.View
            entering={ZoomIn.duration(170).withInitialValues({ opacity: 0, transform: [{ scale: 0.94 }] })}
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <Text style={[typography.headingMedium, { color: theme.text }]}>
              {dialog.title}
            </Text>
            <Text
              style={[
                typography.bodyLarge,
                { color: theme.textSecondary, marginTop: spacing.xs },
              ]}
            >
              {dialog.message}
            </Text>

            <View style={styles.actions}>
              {dialog.hideCancel ? null : (
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => closeWith(false)}
                style={[
                  styles.button,
                  {
                    borderColor: theme.border,
                    backgroundColor: theme.inputBackground,
                  },
                ]}
              >
                <Text style={[typography.label, { color: theme.textSecondary }]}>
                  {dialog.cancelText}
                </Text>
              </TouchableOpacity>
              )}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => closeWith(true)}
                style={[
                  styles.button,
                  {
                    borderColor: danger ? theme.dangerFill : theme.primary,
                    backgroundColor: danger ? theme.dangerFill : theme.primaryLight,
                  },
                ]}
              >
                <Text style={[typography.label, { color: danger ? "#FFFFFF" : theme.primary }]}>
                  {dialog.confirmText}
                </Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </Modal>
    </ConfirmDialogContext.Provider>
  );
}

export function useConfirmDialog() {
  const ctx = useContext(ConfirmDialogContext);
  if (!ctx) {
    throw new Error("useConfirmDialog must be used inside ConfirmDialogProvider");
  }
  return ctx;
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    // A dialog is read in one glance; across a tablet it would not be.
    maxWidth: 440,
    borderRadius: radius.xl,
    borderCurve: "continuous",
    borderWidth: 1,
    padding: spacing.lg,
  },
  actions: {
    marginTop: spacing.md,
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
    minHeight: ms(45),
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
