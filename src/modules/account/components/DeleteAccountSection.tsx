import React, { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

import { useAuth } from "../../../context/AuthContext";
import { useConfirmDialog } from "../../../context/ConfirmDialogContext";
import { useToast } from "../../../context/ToastContext";
import { queryClient } from "../../../core/query/queryClient";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import { clearPaymentLifecycleForUser } from "../../payments/services/paymentStorage";
import { clearAuthSession } from "../../../services/authStorage";
import { radius, spacing, typography } from "../../../theme";
import type { AppTheme } from "../../../types";
import { useAppLock } from "../../pin-auth/context/AppLockContext";
import { SensitiveActionReauthModal } from "../../pin-auth/components/SensitiveActionReauthModal";
import { pinStorage } from "../../pin-auth/services/pinStorage";
import { deleteMyAccount } from "../services/accountDeletionService";
import { ms } from "../../../theme/scale";

const COPY_KEYS = [
  "section",
  "title",
  "description",
  "confirmTitle",
  "confirmMessage",
  "reauthTitle",
  "reauthDescription",
  "invalidPin",
  "pinLockedOut",
  "error",
] as const;

export function DeleteAccountSection() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { locale, t } = useTranslation();
  // The section's words, in the app's language.
  const copy = useMemo(
    () =>
      Object.fromEntries(COPY_KEYS.map((key) => [key, t(`accountDeletion.${key}`)])) as Record<
        (typeof COPY_KEYS)[number],
        string
      >,
    [t],
  );
  const { user, logout } = useAuth();
  const { confirm } = useConfirmDialog();
  const { showToast } = useToast();
  const {
    pinEnabled,
    biometric,
    biometricEnabled,
    submitUnlockPin,
    unlockWithBiometrics,
  } = useAppLock();

  const [reauthVisible, setReauthVisible] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const finalizeDeletion = useCallback(async () => {
    const userId = user?.id ?? null;
    await deleteMyAccount();

    if (userId) {
      await clearPaymentLifecycleForUser(userId).catch(() => undefined);
      try {
        await Promise.all([
          pinStorage.clearPin(userId),
          pinStorage.clearPinSetupState(userId),
        ]);
      } catch {
        // Account deletion must still clear the auth session if local PIN cleanup fails.
      }
    }

    queryClient.clear();
    await clearAuthSession();
    await logout();
  }, [logout, user?.id]);

  const executeDeletion = useCallback(async () => {
    setSubmitting(true);
    setReauthError(null);
    try {
      await finalizeDeletion();
      setReauthVisible(false);
    } catch {
      showToast(copy.error, "error");
    } finally {
      setSubmitting(false);
    }
  }, [copy.error, finalizeDeletion, showToast]);

  const handleBiometric = useCallback(async () => {
    setSubmitting(true);
    setReauthError(null);
    try {
      const authorized = await unlockWithBiometrics();
      if (authorized) {
        await finalizeDeletion();
        setReauthVisible(false);
      } else {
        setReauthVisible(true);
      }
    } catch {
      setReauthVisible(true);
    } finally {
      setSubmitting(false);
    }
  }, [finalizeDeletion, unlockWithBiometrics]);

  const beginDeletion = useCallback(async () => {
    const accepted = await confirm({
      title: copy.confirmTitle,
      message: copy.confirmMessage,
      confirmText: t("common.delete"),
      cancelText: t("common.cancel"),
      variant: "danger",
    });
    if (!accepted) return;

    if (!pinEnabled) {
      await executeDeletion();
      return;
    }

    if (biometricEnabled && biometric?.available) {
      await handleBiometric();
      return;
    }

    setReauthError(null);
    setReauthVisible(true);
  }, [
    biometric?.available,
    biometricEnabled,
    confirm,
    copy.confirmMessage,
    copy.confirmTitle,
    executeDeletion,
    handleBiometric,
    pinEnabled,
    t,
  ]);

  const handlePin = useCallback(
    async (pin: string) => {
      setSubmitting(true);
      setReauthError(null);
      try {
        const result = await submitUnlockPin(pin);
        if (result.status === "unlocked") {
          await finalizeDeletion();
          setReauthVisible(false);
          return;
        }
        if (result.status === "locked") {
          setReauthError(copy.pinLockedOut);
          return;
        }
        setReauthError(
          copy.invalidPin.replace("{count}", String(result.attemptsRemaining)),
        );
      } finally {
        setSubmitting(false);
      }
    },
    [copy.invalidPin, copy.pinLockedOut, finalizeDeletion, submitUnlockPin],
  );

  return (
    <>
      <Text style={styles.sectionTitle}>{copy.section}</Text>
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copy.title}
          disabled={submitting}
          onPress={() => void beginDeletion()}
          style={({ pressed }) => [
            styles.row,
            pressed && styles.pressed,
            submitting && styles.disabled,
          ]}
        >
          <View style={styles.icon}>
            <Ionicons name="trash-outline" size={20} color={theme.dangerColor} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>{copy.title}</Text>
            <Text style={styles.description}>{copy.description}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
        </Pressable>
      </View>

      <SensitiveActionReauthModal
        visible={reauthVisible}
        title={copy.reauthTitle}
        description={copy.reauthDescription}
        biometricAvailable={Boolean(biometricEnabled && biometric?.available)}
        biometricLabel={biometric?.label}
        submitting={submitting}
        errorMessage={reauthError}
        onBiometric={() => void handleBiometric()}
        onSubmitPin={(pin) => void handlePin(pin)}
        onCancel={() => {
          if (submitting) return;
          setReauthError(null);
          setReauthVisible(false);
        }}
      />
    </>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    sectionTitle: {
      ...typography.headingSmall,
      color: theme.dangerColor,
      marginTop: spacing.lg,
      marginBottom: spacing.sm,
    },
    card: {
      overflow: "hidden",
      borderWidth: 1,
      borderColor: theme.debtBg,
      borderRadius: radius.lg,
      backgroundColor: theme.surface,
    },
    row: {
      minHeight: ms(63),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: ms(11),
      paddingVertical: spacing.sm,
    },
    icon: {
      width: ms(38),
      height: ms(38),
      borderRadius: ms(13),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.debtBg,
    },
    copy: { flex: 1, minWidth: 0, gap: ms(3) },
    title: { ...typography.label, color: theme.dangerColor, fontWeight: "800" },
    description: { ...typography.caption, color: theme.textSecondary },
    pressed: { opacity: 0.7 },
    disabled: { opacity: 0.5 },
  });