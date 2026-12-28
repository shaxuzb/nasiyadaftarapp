import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import Ionicons from "@expo/vector-icons/Ionicons";
import { KeyboardAvoidingView, KeyboardController } from "react-native-keyboard-controller";

import { AdminContactButton } from "../modules/support/components/AdminContactButton";
import { AppleAuthButton } from "../components/AppleAuthButton";
import { LanguageSelectorButton } from "../components/LanguageSelectorButton";
import { Appear, PressableScale } from "../components/motion";
import { PrimaryButton } from "../components/PrimaryButton";
import { ScreenContainer } from "../components/ScreenContainer";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTranslation } from "../i18n";
import { getLocalizedApiErrorMessage } from "../i18n/apiErrors";
import {
  AppleSignInFlowError,
  isAppleSignInAvailable,
  requestAppleCredential,
} from "../modules/auth/services/appleSignInService";
import {
  getGoogleSignInErrorKey,
  requestGoogleIdToken,
} from "../modules/auth/services/googleSignInService";
import { requestPhoneAuthCode } from "../services/authApi";
import {
  getActiveCodeRequest,
  readCodeRequestTimes,
  rememberCodeRequest,
} from "../modules/auth/utils/codeRequestCooldown";
import { useTheme } from "../hooks/useTheme";
import { APP_NAME } from "../constants";
import { spacing, typography } from "../theme";
import { PhoneNumberInput } from "../modules/phone/components/PhoneNumberInput";
import {
  emptyPhone,
  isPhoneValid,
  toE164,
  type PhoneValue,
} from "../modules/phone/utils/phoneNumber";
import { ms } from "../theme/scale";

interface Props {
  onGoToVerify: (params: {
    phoneNumber: string;
    maskedPhone: string;
    resendAfterSeconds: number;
  }) => void;
}

export function PhoneAuthScreen({ onGoToVerify }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { loginWithGoogleIdToken, loginWithAppleCredential } = useAuth();
  // Before signing in there is no account to take a country from.
  const [phone, setPhone] = useState<PhoneValue>(() => emptyPhone("UZ"));
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  const canSubmit = useMemo(
    () => isPhoneValid(phone) && !loading,
    [loading, phone],
  );

  useEffect(() => {
    let active = true;
    if (Platform.OS !== "ios") return undefined;

    void isAppleSignInAvailable()
      .then((available) => {
        if (active) setAppleAvailable(available);
      })
      .catch(() => {
        if (active) setAppleAvailable(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const requestingRef = useRef(false);
  const handleRequestCode = useCallback(async () => {
    if (!isPhoneValid(phone)) {
      showToast(t("auth.phoneAuth.phoneError"), "error");
      return;
    }
    // The number is right: the keyboard goes, so the button's progress and
    // the next screen are seen whole. A wrong number keeps it, to correct.
    Keyboard.dismiss();
    void KeyboardController.dismiss();

    const normalizedPhone = toE164(phone);

    // A code was sent to this number moments ago and the server will not send
    // another yet. Coming back from the code screen and tapping again used to
    // fire a request that was bound to be refused; now it returns to the code
    // that is already on its way.
    const active = getActiveCodeRequest("login", normalizedPhone);
    if (active) {
      onGoToVerify({
        phoneNumber: normalizedPhone,
        maskedPhone: active.maskedPhone,
        resendAfterSeconds: active.resendAfterSeconds,
      });
      showToast(t("auth.phoneAuth.codeAlreadySent"), "success");
      return;
    }

    // State alone lets a second tap through before the button re-renders.
    if (requestingRef.current) return;
    requestingRef.current = true;
    setLoading(true);
    try {
      const response = await requestPhoneAuthCode({
        phoneNumber: normalizedPhone,
      });
      const times = readCodeRequestTimes(response);
      rememberCodeRequest("login", normalizedPhone, response.maskedPhone, times);
      onGoToVerify({
        phoneNumber: normalizedPhone,
        maskedPhone: response.maskedPhone,
        resendAfterSeconds: times.resendAfterSeconds,
      });
      showToast(t("auth.phoneAuth.smsSent"), "success");
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(
          error,
          "auth.phoneAuth.requestError",
          t,
        ),
        "error",
      );
    } finally {
      requestingRef.current = false;
      setLoading(false);
    }
  }, [onGoToVerify, phone, showToast, t]);

  const handleGoogleLogin = useCallback(async () => {
    if (googleLoading || loading) return;

    try {
      setGoogleLoading(true);
      const idToken = await requestGoogleIdToken();
      await loginWithGoogleIdToken(idToken);
      showToast(t("auth.login.googleSuccess"), "success");
    } catch (error) {
      showToast(t(getGoogleSignInErrorKey(error)), "error");
    } finally {
      setGoogleLoading(false);
    }
  }, [googleLoading, loading, loginWithGoogleIdToken, showToast, t]);

  const handleAppleLogin = useCallback(async () => {
    if (appleLoading || loading) return;

    setAppleLoading(true);
    try {
      const credential = await requestAppleCredential();
      await loginWithAppleCredential({
        identityToken: credential.identityToken,
      });
      showToast(t("auth.login.success"), "success");
    } catch (error) {
      if (
        error instanceof AppleSignInFlowError &&
        error.reason === "cancelled"
      ) {
        return;
      }
      showToast(
        getLocalizedApiErrorMessage(error, "common.unexpectedError", t),
        "error",
      );
    } finally {
      setAppleLoading(false);
    }
  }, [appleLoading, loading, loginWithAppleCredential, showToast, t]);

  return (
    <ScreenContainer
      padded={false}
      safeAreaColor={theme.hero}
      bounces={false}
      overScrollMode="never"
      style={styles.screenInner}
      contentContainerStyle={styles.scrollContent}
    >
      <StatusBar style="light" />
      <KeyboardAvoidingView
        style={[styles.keyboardWrap, { backgroundColor: theme.background }]}
        behavior="padding"
      >
        <View style={[styles.hero, { backgroundColor: theme.hero }]}>
          <View style={styles.topBar}>
            <LanguageSelectorButton onHero />
          </View>
          <Appear style={styles.headerWrap}>
            <View style={styles.logoWrap}>
              <Image
                source={require("../../assets/logo-mark.webp")}
                style={styles.logo}
              />
            </View>
            <Text style={styles.title}>{APP_NAME}</Text>
            <Text style={[styles.desc, { color: theme.heroText }]}>
              {t("auth.tagline")}
            </Text>
          </Appear>
        </View>

        <View style={[styles.sheet, { backgroundColor: theme.background }]}>
        <Appear order={2} style={styles.wrapper}>
          <Text style={[styles.formTitle, { color: theme.text }]} accessibilityRole="header">
            {t("auth.phoneHeading")}
          </Text>
          <Text style={[styles.formHint, { color: theme.textSecondary }]}>
            {t("auth.phoneHint")}
          </Text>

          <View style={styles.form}>
            {/* Signing in and signing up: Uzbek numbers only (+998). */}
            <PhoneNumberInput
              label={t("auth.phoneAuth.phoneLabel")}
              value={phone}
              onChange={setPhone}
              lockedCountry="UZ"
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleRequestCode();
              }}
            />

            <PrimaryButton
              label={t("auth.phoneAuth.sendCode")}
              onPress={() => {
                void handleRequestCode();
              }}
              loading={loading}
              disabled={!canSubmit}
              style={styles.authAction}
            />
          </View>

          <View style={styles.divider}>
            <View
              style={[styles.dividerLine, { backgroundColor: theme.border }]}
            />
            <Text style={[styles.dividerText, { color: theme.textMuted }]}>
              {t("common.or")}
            </Text>
            <View
              style={[styles.dividerLine, { backgroundColor: theme.border }]}
            />
          </View>

          {Platform.OS === "ios" && appleAvailable ? (
            <AppleAuthButton
              variant="signIn"
              loading={appleLoading}
              onPress={() => {
                void handleAppleLogin();
              }}
            />
          ) : null}

          <PressableScale
            style={[
              styles.googleBtn,
              {
                borderColor: theme.border,
                backgroundColor: theme.surface,
                opacity: googleLoading ? 0.7 : 1,
              },
            ]}
            onPress={() => {
              void handleGoogleLogin();
            }}
            disabled={googleLoading || loading}
            accessibilityState={{
              disabled: googleLoading || loading,
              busy: googleLoading,
            }}
          >
            {googleLoading ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Ionicons name="logo-google" size={20} color={theme.text} />
            )}
            <Text style={[styles.providerLabel, { color: theme.text }]}>
              {googleLoading
                ? t("auth.login.googleSigningIn")
                : t("auth.login.googleSignIn")}
            </Text>
          </PressableScale>

          <View style={styles.spacer} />
          <AdminContactButton style={styles.adminContact} />
        </Appear>
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  screenInner: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  keyboardWrap: { flex: 1 },
  hero: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    // The sheet's rounded top lies over the last of it.
    paddingBottom: ms(49),
  },
  topBar: { alignItems: "flex-end" },
  headerWrap: { alignItems: "center", marginTop: spacing.xs },
  logoWrap: {
    width: ms(83),
    height: ms(83),
    alignItems: "center",
    justifyContent: "center",
  },
  logo: { width: ms(105), height: ms(105) },
  title: { ...typography.displayMedium, marginTop: spacing.sm, color: "#FFFFFF", fontWeight: "800" },
  desc: { ...typography.bodyMedium, marginTop: ms(2), fontSize: ms(16), lineHeight: ms(22) },
  sheet: {
    flex: 1,
    marginTop: -ms(25),
    paddingHorizontal: ms(18),
    paddingTop: ms(26),
    paddingBottom: spacing.lg,
    borderTopLeftRadius: ms(28),
    borderTopRightRadius: ms(28),
    borderCurve: "continuous",
  },
  wrapper: { flex: 1, width: "100%", maxWidth: 520, alignSelf: "center" },
  formTitle: { ...typography.headingLarge, fontSize: ms(24), fontWeight: "800" },
  formHint: { ...typography.bodyMedium, marginTop: ms(4), fontSize: ms(15), lineHeight: ms(21) },
  form: { width: "100%", marginTop: ms(18) },
  authAction: { minHeight: ms(50), marginTop: spacing.xs },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: ms(18),
    marginBottom: ms(11),
  },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { ...typography.bodyMedium },
  googleBtn: {
    marginTop: spacing.sm,
    minHeight: ms(49),
    borderWidth: 1.5,
    borderRadius: ms(16),
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  providerLabel: { ...typography.label, fontSize: ms(16), lineHeight: ms(21), fontWeight: "700" },
  spacer: { flex: 1 },
  adminContact: { marginTop: spacing.md },
});
