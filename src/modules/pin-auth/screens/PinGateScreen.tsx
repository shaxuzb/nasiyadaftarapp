import React, { useEffect, useMemo, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { PressableScale } from "../../../components/motion";
import { useTheme } from "../../../hooks/useTheme";
import { useAppIcon } from "../../app-icon/appIconStore";
import { AppTheme } from "../../../types";
import { radius, spacing, typography } from "../../../theme";
import { useAppLock } from "../context/AppLockContext";
import { useConfirmDialog } from "../../../context/ConfirmDialogContext";
import { useTranslation } from "../../../i18n";
import { PIN_LENGTH, validatePin } from "../utils/pinValidation";
import {
  formatLockoutCountdown,
  getLockoutSeconds,
} from "../utils/pinLockout";
import { ms } from "../../../theme/scale";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];
const wait = (duration: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, duration));

export function PinGateScreen() {
  const theme = useTheme();
  const { height } = useWindowDimensions();
  // A short phone gets smaller keys, so nothing is pushed off the screen.
  const keySize = height < 720 ? 62 : 76;
  const styles = useMemo(() => createStyles(theme, keySize), [keySize, theme]);
  const { image: appIcon } = useAppIcon();
  const { t } = useTranslation();
  const {
    setupRequired,
    displayName,
    biometric,
    biometricEnabled,
    pinLockedUntilMs,
    submitSetupPin,
    submitUnlockPin,
    unlockWithBiometrics,
    resetPinAndLogout,
  } = useAppLock();
  const { confirm } = useConfirmDialog();
  const [value, setValue] = useState("");
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [lockSeconds, setLockSeconds] = useState(0);
  const [passed, setPassed] = useState(false);
  const [busy, setBusy] = useState(false);
  const autoPrompted = React.useRef(false);
  const shake = React.useRef(new Animated.Value(0)).current;
  const success = React.useRef(new Animated.Value(1)).current;
  const biometricLabel =
    biometric?.label === "Barmoq izi"
      ? t("security.fingerprint")
      : biometric?.label ?? t("security.biometric");

  const animateError = (text: string) => {
    success.stopAnimation();
    success.setValue(1);
    Animated.sequence([
      Animated.timing(shake, {
        toValue: -9,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 9,
        duration: 45,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: -5,
        duration: 40,
        useNativeDriver: true,
      }),
      Animated.spring(shake, {
        toValue: 0,
        friction: 7,
        tension: 120,
        useNativeDriver: true,
      }),
    ]).start();
    setPassed(false);
    setMessage(text);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const submit = async (pin: string) => {
    setValue("");
    setBusy(true);
    try {
      if (setupRequired) {
        if (!firstPin) {
          const result = validatePin(pin);
          if (!result.valid) {
            animateError(
              result.code === "length"
                ? t("security.pinLengthError")
                : t("security.pinWeakError"),
            );
            return;
          }
          setFirstPin(pin);
          setMessage("");
          return;
        }
        if (pin !== firstPin) {
          setFirstPin(null);
          animateError(t("security.pinMismatch"));
          return;
        }
        Animated.spring(success, {
          toValue: 1.12,
          friction: 5,
          tension: 100,
          useNativeDriver: true,
        }).start();
        setPassed(true);
        setMessage(t("security.pinSaving"));
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
        await wait(220);
        await submitSetupPin(pin);
        return;
      }

      Animated.spring(success, {
        toValue: 1.12,
        friction: 5,
        tension: 100,
        useNativeDriver: true,
      }).start();
      setPassed(true);
      const result = await submitUnlockPin(pin);
      if (result.status === "invalid")
        animateError(t("security.pinInvalidAttempts", { count: result.attemptsRemaining }));
      else if (result.status === "locked")
        animateError(
          t("security.pinLockedOut", {
            time: formatLockoutCountdown(
              getLockoutSeconds(result.lockedUntilMs, Date.now()),
            ),
          }),
        );
      else
        void Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        );
    } catch (error) {
      animateError(
        error instanceof Error && error.message === "length"
          ? t("security.pinLengthError")
          : error instanceof Error && error.message === "weak"
            ? t("security.pinWeakError")
            : t("security.pinSaveError"),
      );
    } finally {
      setBusy(false);
    }
  };

  // The deadline is stored, so a lockout survives closing the app. Ticking it
  // down here keeps the countdown honest without polling storage.
  useEffect(() => {
    if (pinLockedUntilMs === null) {
      setLockSeconds(0);
      return undefined;
    }

    const tick = () =>
      setLockSeconds(getLockoutSeconds(pinLockedUntilMs, Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [pinLockedUntilMs]);

  const isLockedOut = lockSeconds > 0;
  const lockMessage = isLockedOut
    ? t("security.pinLockedOut", {
        time: formatLockoutCountdown(lockSeconds),
      })
    : "";

  useEffect(() => {
    if (isLockedOut) setValue("");
  }, [isLockedOut]);

  const press = (digit: string) => {
    if (busy || isLockedOut) return;
    if (digit === "back") {
      setValue((current) => current.slice(0, -1));
      return;
    }
    if (!digit || value.length >= PIN_LENGTH) return;
    const next = value + digit;
    setValue(next);
    setMessage("");
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (next.length === PIN_LENGTH) void submit(next);
  };

  // Biometrics stay open during a PIN lockout: a fingerprint cannot be
  // guessed, and the OS rate-limits it on its own.
  const onBiometric = async () => {
    if (busy || !biometricEnabled) return;
    setBusy(true);
    setPassed(true);
    setMessage(t("security.pinConfirming"));
    Animated.spring(success, {
      toValue: 1.12,
      friction: 5,
      tension: 100,
      useNativeDriver: true,
    }).start();
    try {
      const unlocked = await unlockWithBiometrics();
      if (!unlocked)
        animateError(t("security.biometricDeclined", { label: biometricLabel }));
    } catch {
      animateError(
        t("security.biometricDeclined", { label: biometricLabel }),
      );
    } finally {
      setBusy(false);
    }
  };

  const onForgotPin = async () => {
    if (busy) return;
    const accepted = await confirm({
      title: t("security.forgotPinTitle"),
      message: t("security.forgotPinMessage"),
      confirmText: t("security.forgotPinConfirm"),
      cancelText: t("common.cancel"),
      variant: "danger",
    });
    if (!accepted) return;
    setBusy(true);
    await resetPinAndLogout();
  };

  React.useEffect(() => {
    if (
      setupRequired ||
      !biometric?.available ||
      !biometricEnabled ||
      autoPrompted.current
    )
      return;
    autoPrompted.current = true;
    let active = true;
    setBusy(true);
    setPassed(true);
    setMessage(t("security.pinChecking"));
    Animated.spring(success, {
      toValue: 1.12,
      friction: 5,
      tension: 100,
      useNativeDriver: true,
    }).start();
    void unlockWithBiometrics()
      .then((unlocked) => {
        if (!active) return;
        if (!unlocked)
          animateError(t("security.biometricDeclined", { label: biometricLabel }));
      })
      .catch(() => {
        if (!active) return;
        animateError(t("security.biometricDeclined", { label: biometricLabel }));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
      success.stopAnimation();
      shake.stopAnimation();
    };
  }, [biometric, biometricEnabled, biometricLabel, setupRequired, t, unlockWithBiometrics]);

  const confirming = setupRequired && firstPin !== null;
  const title = setupRequired
    ? confirming
      ? t("security.pinRepeat")
      : t("security.pinCreate")
    : t("security.welcome", { name: displayName.split(" ")[0] });
  const description = setupRequired
    ? confirming
      ? t("security.pinRepeatDescription")
      : t("security.pinCreateDescription")
    : t("security.pinEnterDescription");

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.content}>
        {setupRequired ? (
          <View style={styles.progress}>
            <View
              style={[styles.progressBar, { backgroundColor: theme.primaryFill }]}
            />
            <View
              style={[
                styles.progressBar,
                { backgroundColor: confirming ? theme.primaryFill : theme.border },
              ]}
            />
          </View>
        ) : (
          <Animated.View
            style={[styles.icon, { transform: [{ scale: success }] }]}
          >
            <Image source={appIcon} style={styles.appIcon} />
            {passed ? (
              <View style={styles.passedMark}>
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
              </View>
            ) : null}
          </Animated.View>
        )}
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
        <Animated.View
          style={[styles.dots, { transform: [{ translateX: shake }] }]}
        >
          {Array.from({ length: PIN_LENGTH }, (_, index) => (
            <View
              key={index}
              style={[
                styles.dot,
                {
                  borderColor:
                    message && !passed ? theme.dangerColor : theme.textMuted,
                },
                index < value.length && {
                  borderColor:
                    message && !passed ? theme.dangerColor : theme.primary,
                  backgroundColor:
                    message && !passed ? theme.dangerColor : theme.primary,
                },
              ]}
            />
          ))}
        </Animated.View>
        {lockMessage || message ? (
          <Text
            style={[
              styles.message,
              { color: passed ? theme.successColor : theme.dangerColor },
            ]}
          >
            {lockMessage || message}
          </Text>
        ) : (
          <View style={styles.messageSpacer} />
        )}
        {busy ? (
          <View style={styles.loadingPanel}>
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={styles.loadingText}>
              {passed ? t("security.pinConfirming") : t("security.pinChecking")}
            </Text>
          </View>
        ) : (
          <View style={styles.keypad}>
            {DIGITS.map((digit, index) => {
              if (index === 9 && !setupRequired && biometricEnabled) {
                return (
                  <PressableScale
                    key="biometric"
                    scaleTo={0.92}
                    accessibilityRole="button"
                    accessibilityLabel={t("security.biometricLogin", { label: biometricLabel })}
                    onPress={() => void onBiometric()}
                    style={[styles.key, styles.biometricKey]}
                  >
                    <Ionicons
                      name={biometric?.icon ?? "finger-print-outline"}
                      size={34}
                      color={theme.primary}
                    />
                  </PressableScale>
                );
              }
              return digit ? (
                <PressableScale
                  key={digit}
                  scaleTo={0.92}
                  accessibilityRole="button"
                  accessibilityLabel={digit === "back" ? t("security.deleteDigit") : digit}
                  onPress={() => press(digit)}
                  style={[styles.key, digit !== "back" && styles.digitKey]}
                >
                  <Text style={styles.keyText}>
                    {digit === "back" ? (
                      <Ionicons name="backspace-outline" size={28} color={theme.textSecondary} />
                    ) : (
                      digit
                    )}
                  </Text>
                </PressableScale>
              ) : (
                <View key={`empty-${index}`} style={styles.key} />
              );
            })}
          </View>
        )}
        {!setupRequired && !busy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("security.forgotPinTitle")}
            onPress={() => void onForgotPin()}
            style={({ pressed }) => [
              styles.forgotButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.forgotText}>{t("security.forgotPinTitle")}</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme, keySize: number) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    content: { flex: 1, alignItems: "center", padding: spacing.lg },
    icon: { marginTop: keySize < 70 ? spacing.sm : spacing.xl },
    appIcon: { width: ms(79), height: ms(79), borderRadius: ms(22) },
    passedMark: {
      position: "absolute",
      right: -8,
      bottom: -8,
      width: ms(30),
      height: ms(30),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(16),
      borderWidth: 3,
      borderColor: theme.background,
      backgroundColor: theme.paymentFill,
    },
    title: {
      ...typography.headingLarge,
      color: theme.text,
      textAlign: "center",
      marginTop: ms(19),
      fontSize: ms(26),
      lineHeight: ms(33),
      fontWeight: "800",
    },
    description: {
      ...typography.bodySmall,
      color: theme.textSecondary,
      textAlign: "center",
      maxWidth: 320,
      marginTop: spacing.xs,
      fontSize: ms(16),
      lineHeight: ms(22),
    },
    progress: { flexDirection: "row", gap: ms(6), marginTop: spacing.sm, marginBottom: keySize < 70 ? 0 : spacing.lg },
    progressBar: { width: ms(38), height: 5, borderRadius: 3 },
    dots: {
      flexDirection: "row",
      gap: ms(16),
      marginTop: keySize < 70 ? spacing.lg : spacing.xl,
      minHeight: ms(20),
    },
    dot: { width: ms(18), height: ms(18), borderRadius: ms(9), borderWidth: 2 },
    message: {
      ...typography.caption,
      textAlign: "center",
      marginTop: spacing.md,
      fontSize: ms(15),
      lineHeight: ms(20),
    },
    messageSpacer: { height: ms(28) },
    keypad: {
      width: keySize * 3 + 72,
      marginTop: "auto",
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: ms(11),
      paddingBottom: spacing.md,
    },
    loadingPanel: {
      height: keySize * 4 + 36,
      width: ms(282),
      marginTop: "auto",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.sm,
    },
    loadingText: {
      ...typography.caption,
      color: theme.textSecondary,
      fontSize: ms(15),
      lineHeight: ms(20),
    },
    key: {
      width: keySize,
      height: keySize,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: keySize / 2,
    },
    digitKey: { backgroundColor: theme.surface, boxShadow: theme.cardShadow },
    biometricKey: { backgroundColor: theme.primaryLight },
    keyText: { color: theme.text, fontSize: ms(29), fontWeight: "500" },
    pressed: { opacity: 0.72 },
    forgotButton: {
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(6),
      paddingHorizontal: spacing.md,
      borderRadius: radius.md,
    },
    forgotText: {
      ...typography.label,
      color: theme.primary,
      fontSize: ms(15),
      lineHeight: ms(20),
      fontWeight: "700",
    },
  });
