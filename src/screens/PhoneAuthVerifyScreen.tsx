import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useIsFocused } from "@react-navigation/native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";

import { Appear } from "../components/motion";
import { LanguageSelectorButton } from "../components/LanguageSelectorButton";
import { OtpInput, OtpInputHandle } from "../components/OtpInput";
import { PrimaryButton } from "../components/PrimaryButton";
import { ScreenContainer } from "../components/ScreenContainer";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTranslation } from "../i18n";
import { getLocalizedApiErrorMessage } from "../i18n/apiErrors";
import { useOtpAutoFill } from "../modules/auth/hooks/useOtpAutoFill";
import { requestPhoneAuthCode } from "../services/authApi";
import {
  DEFAULT_RESEND_AFTER_SECONDS,
  forgetCodeRequest,
  readCodeRequestTimes,
  rememberCodeRequest,
} from "../modules/auth/utils/codeRequestCooldown";
import { useTheme } from "../hooks/useTheme";
import { maskPhoneForDisplay } from "../modules/phone/utils/phoneNumber";
import { spacing, typography } from "../theme";
import { ms } from "../theme/scale";

const OTP_LENGTH = 6;

interface Props {
  phoneNumber: string;
  maskedPhone: string;
  /** Seconds until another code may be requested. */
  resendAfterSeconds: number;
  onGoBack: () => void;
}

export function PhoneAuthVerifyScreen({
  phoneNumber,
  maskedPhone,
  resendAfterSeconds,
  onGoBack,
}: Props) {
  const theme = useTheme();
  const isFocused = useIsFocused();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { loginWithPhoneCode } = useAuth();
  const otpInputRef = useRef<OtpInputHandle>(null);
  const verifyingRef = useRef(false);
  const resendingRef = useRef(false);
  const lastSubmittedCodeRef = useRef<string | null>(null);

  const [code, setCode] = useState("");
  const [phoneMaskedValue, setPhoneMaskedValue] = useState(
    maskedPhone || maskPhoneForDisplay(phoneNumber),
  );
  // Counts down to when the server will accept another request, which is what
  // the "resend" button waits for.
  const [secondsLeft, setSecondsLeft] = useState(
    Math.max(0, Math.floor(resendAfterSeconds || DEFAULT_RESEND_AFTER_SECONDS)),
  );
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  // Why the last code was refused; gone as soon as another is typed.
  const [codeError, setCodeError] = useState<string | null>(null);

  const canVerify = useMemo(() => code.trim().length === OTP_LENGTH, [code]);
  const canResend = secondsLeft <= 0;

  const focusOtpInput = useCallback(() => {
    requestAnimationFrame(() => otpInputRef.current?.focus());
  }, []);

  const resetOtpInput = useCallback(() => {
    lastSubmittedCodeRef.current = null;
    setCode("");
    focusOtpInput();
  }, [focusOtpInput]);

  const handleCodeChange = useCallback((value: string) => {
    if (value.length < OTP_LENGTH) {
      lastSubmittedCodeRef.current = null;
    }
    if (value) setCodeError(null);
    setCode(value);
  }, []);

  const { restartListening } = useOtpAutoFill({
    onCodeReceived: handleCodeChange,
    autoStart: true,
  });

  useEffect(() => {
    if (!isFocused) return;

    focusOtpInput();
    const keyboardSubscription = Keyboard.addListener("keyboardDidHide", () => {
      if (!verifyingRef.current && !resendingRef.current) {
        focusOtpInput();
      }
    });

    return () => keyboardSubscription.remove();
  }, [focusOtpInput, isFocused]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((previous) => (previous <= 1 ? 0 : previous - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft]);

  const requestCode = useCallback(async () => {
    if (resendingRef.current || !canResend) return;

    resendingRef.current = true;
    setResending(true);
    lastSubmittedCodeRef.current = null;
    setCode("");
    setCodeError(null);

    try {
      await restartListening();
      const response = await requestPhoneAuthCode({ phoneNumber });
      const times = readCodeRequestTimes(response);
      rememberCodeRequest("login", phoneNumber, response.maskedPhone, times);
      setPhoneMaskedValue(response.maskedPhone);
      setSecondsLeft(times.resendAfterSeconds);
      focusOtpInput();
      showToast(t("auth.smsVerify.resendSuccess"), "success");
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, "auth.phoneAuth.requestError", t),
        "error",
      );
    } finally {
      resendingRef.current = false;
      setResending(false);
    }
  }, [canResend, focusOtpInput, phoneNumber, restartListening, showToast, t]);

  const handleVerify = useCallback(
    async (submittedCode?: string) => {
      const normalizedCode = (submittedCode ?? code).trim();

      if (normalizedCode.length !== OTP_LENGTH) {
        showToast(t("auth.smsVerify.invalidCode"), "error");
        return;
      }
      if (verifyingRef.current || resending) return;

      verifyingRef.current = true;
      lastSubmittedCodeRef.current = normalizedCode;
      setVerifying(true);
      try {
        await loginWithPhoneCode(phoneNumber, normalizedCode);
        // Used; the number starts clean the next time someone signs in.
        forgetCodeRequest("login", phoneNumber);
        showToast(t("auth.phoneAuth.success"), "success");
      } catch (error) {
        setCodeError(getLocalizedApiErrorMessage(error, "auth.smsVerify.expiredCode", t));
        resetOtpInput();
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [
      code,
      loginWithPhoneCode,
      phoneNumber,
      resetOtpInput,
      resending,
      showToast,
      t,
    ],
  );

  useEffect(() => {
    const normalizedCode = code.trim();
    if (
      normalizedCode.length !== OTP_LENGTH ||
      verifying ||
      resending ||
      lastSubmittedCodeRef.current === normalizedCode
    ) {
      return;
    }

    lastSubmittedCodeRef.current = normalizedCode;
    void handleVerify(normalizedCode);
  }, [code, handleVerify, resending, verifying]);

  return (
    <ScreenContainer
      padded={false}
      style={styles.screenInner}
      contentContainerStyle={styles.scrollContent}
    >
      <KeyboardAvoidingView style={styles.keyboardWrap} behavior="padding">
        <View style={styles.wrapper}>
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={onGoBack}
              style={[styles.backButton, { backgroundColor: theme.surface }]}
              accessibilityRole="button"
              accessibilityLabel={t("common.back")}
            >
              <Ionicons name="arrow-back" size={23} color={theme.text} />
            </TouchableOpacity>
            <LanguageSelectorButton />
          </View>

          <Appear style={styles.body}>
            <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
              {t("auth.smsVerify.title")}
            </Text>
            <Text style={[styles.desc, { color: theme.textSecondary }]}>
              {t("auth.smsVerify.sentTo", { phone: phoneMaskedValue })}
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onGoBack}
              style={styles.changeNumber}
            >
              <Text style={[styles.link, { color: theme.primary }]}>
                {t("auth.changeNumber")}
              </Text>
            </TouchableOpacity>

            <OtpInput
              ref={otpInputRef}
              value={code}
              onChange={handleCodeChange}
              length={OTP_LENGTH}
              autoFocus
              invalid={codeError !== null}
            />
            {codeError ? (
              <View style={styles.errorRow} accessibilityLiveRegion="polite">
                <Ionicons name="alert-circle-outline" size={20} color={theme.dangerColor} />
                <Text style={[styles.errorText, { color: theme.dangerColor }]}>{codeError}</Text>
              </View>
            ) : null}

            <PrimaryButton
              label={t("auth.smsVerify.verifyAction")}
              onPress={() => {
                void handleVerify();
              }}
              loading={verifying}
              disabled={!canVerify || resending}
              style={styles.verifyButton}
            />

            <TouchableOpacity
              onPress={() => void requestCode()}
              disabled={!canResend || verifying || resending}
              style={styles.resendButton}
            >
              {resending ? (
                <ActivityIndicator size="small" color={theme.primary} />
              ) : (
                <Text
                  style={[
                    typography.label,
                    {
                      color: canResend ? theme.primary : theme.textMuted,
                    },
                  ]}
                >
                  {canResend
                    ? t("auth.smsVerify.resend")
                    : t("auth.smsVerify.resendCountdown", {
                        seconds: secondsLeft,
                      })}
                </Text>
              )}
            </TouchableOpacity>
          </Appear>
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenInner: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: ms(18),
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  keyboardWrap: { flex: 1 },
  wrapper: { width: "100%", maxWidth: 520, alignSelf: "center" },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backButton: {
    width: ms(41),
    height: ms(41),
    borderRadius: ms(14),
    alignItems: "center",
    justifyContent: "center",
  },
  body: { width: "100%", marginTop: ms(23) },
  title: { ...typography.displayMedium, fontWeight: "800" },
  desc: { ...typography.bodyMedium, marginTop: spacing.sm, fontSize: ms(16), lineHeight: ms(22) },
  changeNumber: { alignSelf: "flex-start", minHeight: ms(42), justifyContent: "center", marginBottom: ms(9) },
  link: { ...typography.label, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
  errorRow: { flexDirection: "row", alignItems: "center", gap: ms(7), marginTop: ms(12) },
  errorText: { flex: 1, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
  verifyButton: { marginTop: ms(16), minHeight: ms(50) },
  resendButton: {
    alignItems: "center",
    minHeight: ms(42),
    justifyContent: "center",
  },
});
