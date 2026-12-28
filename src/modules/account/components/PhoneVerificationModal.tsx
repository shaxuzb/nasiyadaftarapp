import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Keyboard, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { KeyboardAwareScrollView, KeyboardController } from "react-native-keyboard-controller";

import { OtpInput, OtpInputHandle } from "../../../components/OtpInput";
import { PrimaryButton } from "../../../components/PrimaryButton";
import { useTheme } from "../../../hooks/useTheme";
import { AppTheme } from "../../../types";
import { PhoneNumberInput } from "../../phone/components/PhoneNumberInput";
import { useAccountPhoneCountry } from "../../phone/hooks/useAccountPhoneCountry";
import {
  isPhoneValid,
  phoneFromStored,
  toE164,
  type PhoneValue,
} from "../../phone/utils/phoneNumber";
import {
  requestProfilePhoneCode,
} from "../services/accountService";
import { useOtpAutoFill } from "../../auth/hooks/useOtpAutoFill";
import {
  forgetCodeRequest,
  getActiveCodeRequest,
  readCodeRequestTimes,
  rememberCodeRequest,
} from "../../auth/utils/codeRequestCooldown";
import { useTranslation } from "../../../i18n";
import { getLocalizedApiErrorMessage } from "../../../i18n/apiErrors";
import { ms } from "../../../theme/scale";

// What the user was doing when verification was asked for, so the modal can
// say why it opened. Without one it shows the general explanation.
export type PhoneVerificationPurpose = "sms" | "telegram";

const PURPOSE_DESCRIPTION_KEYS = {
  sms: "security.phoneVerificationSmsDescription",
  telegram: "security.phoneVerificationTelegramDescription",
} as const;

interface Props {
  visible: boolean;
  purpose?: PhoneVerificationPurpose;
  currentPhone?: string | null;
  onDismiss: () => void;
  /** iOS only: the modal has finished animating out. */
  onClosed?: () => void;
  onVerified: (phoneNumber: string, code: string) => Promise<void> | void;
}

const OTP_LENGTH = 6;

function PhoneOtpAutoFill({
  onCodeReceived,
}: {
  onCodeReceived: (code: string) => void;
}) {
  useOtpAutoFill({ onCodeReceived });
  return null;
}

export function PhoneVerificationModal({
  visible,
  purpose,
  currentPhone,
  onDismiss,
  onClosed,
  onVerified,
}: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const otpRef = useRef<OtpInputHandle>(null);
  const requestingRef = useRef(false);
  // The number being changed, in its own country; otherwise the account's.
  const accountCountry = useAccountPhoneCountry();
  const [phone, setPhone] = useState<PhoneValue>(() =>
    phoneFromStored(currentPhone, accountCountry),
  );
  const [requestedPhone, setRequestedPhone] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "code">("phone");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const isChange = Boolean(currentPhone?.trim());

  const handlePhoneChange = useCallback((value: PhoneValue) => {
    setPhone(value);
    setError((current) => (current ? undefined : current));
  }, []);

  const handleAutoFilledCode = useCallback((value: string) => {
    setCode(value);
    setError(undefined);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setPhone(phoneFromStored(currentPhone, accountCountry));
    setRequestedPhone("");
    setMaskedPhone("");
    setCode("");
    setStage("phone");
    setError(undefined);
  }, [accountCountry, currentPhone, visible]);

  async function handleRequest() {
    if (!isPhoneValid(phone)) {
      setError(t("errors.validation"));
      return;
    }
    // The number is right: the keyboard goes while the code is requested.
    Keyboard.dismiss();
    void KeyboardController.dismiss();

    const normalizedPhone = toE164(phone);

    // "Change number" and back again with the same number: the code already
    // sent is still good and another would be refused, so go straight to it.
    const active = getActiveCodeRequest("profile", normalizedPhone);
    if (active) {
      setRequestedPhone(normalizedPhone);
      setMaskedPhone(active.maskedPhone);
      setError(undefined);
      setStage("code");
      requestAnimationFrame(() => otpRef.current?.focus());
      return;
    }

    if (requestingRef.current) return;
    requestingRef.current = true;
    setLoading(true);
    setError(undefined);
    try {
      const response = await requestProfilePhoneCode({
        phoneNumber: normalizedPhone,
      });
      rememberCodeRequest(
        "profile",
        normalizedPhone,
        response.maskedPhone,
        readCodeRequestTimes(response),
      );
      setRequestedPhone(normalizedPhone);
      setMaskedPhone(response.maskedPhone);
      setStage("code");
      requestAnimationFrame(() => otpRef.current?.focus());
    } catch (requestError) {
      setError(getLocalizedApiErrorMessage(requestError, "errors.generic", t));
    } finally {
      requestingRef.current = false;
      setLoading(false);
    }
  }

  async function handleConfirm() {
    if (code.trim().length !== OTP_LENGTH) {
      setError(t("security.otpRequired"));
      return;
    }

    setLoading(true);
    setError(undefined);
    try {
      await onVerified(requestedPhone, code.trim());
      forgetCodeRequest("profile", requestedPhone);
      onDismiss();
    } catch (confirmError) {
      setError(
        getLocalizedApiErrorMessage(confirmError, "security.otpExpired", t),
      );
      setCode("");
      requestAnimationFrame(() => otpRef.current?.focus());
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
      onDismiss={onClosed}
    >
      <KeyboardAwareScrollView
        contentContainerStyle={styles.overlay}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        bottomOffset={20}
      >
        <View style={styles.card}>
          <View style={styles.iconWrap}>
            <Ionicons
              name="phone-portrait-outline"
              size={27}
              color={theme.primary}
            />
          </View>
          <Text style={styles.title}>
            {isChange ? t("security.updatePhone") : t("security.linkPhone")}
          </Text>
          <Text style={styles.description}>
            {stage === "phone"
              ? t(
                  purpose
                    ? PURPOSE_DESCRIPTION_KEYS[purpose]
                    : "security.phoneVerificationDescription",
                )
              : t("security.enterCodeForPhone", {
                  phone: maskedPhone || requestedPhone,
                })}
          </Text>

          {visible ? (
            <PhoneOtpAutoFill onCodeReceived={handleAutoFilledCode} />
          ) : null}

          {stage === "phone" ? (
            <PhoneNumberInput
              label={t("security.phoneNumber")}
              value={phone}
              onChange={handlePhoneChange}
              error={error}
              autoFocus
            />
          ) : (
            <View style={styles.codeSection}>
              <Text style={styles.codeLabel}>
                {t("security.verificationCode")}
              </Text>
              <OtpInput
                ref={otpRef}
                value={code}
                onChange={(value) => {
                  setCode(value);
                  if (error) setError(undefined);
                }}
                length={OTP_LENGTH}
                autoFocus
              />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setStage("phone");
                  setCode("");
                  setError(undefined);
                }}
                style={styles.changePhoneButton}
              >
                <Text style={styles.changePhoneText}>
                  {t("security.changePhone")}
                </Text>
              </Pressable>
            </View>
          )}

          <PrimaryButton
            label={
              stage === "phone" ? t("security.sendCode") : t("common.confirm")
            }
            onPress={() => {
              void (stage === "phone" ? handleRequest() : handleConfirm());
            }}
            loading={loading}
            disabled={loading}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.later")}
            disabled={loading}
            onPress={onDismiss}
            style={styles.laterButton}
          >
            <Text style={styles.laterText}>{t("common.later")}</Text>
          </Pressable>
        </View>
      </KeyboardAwareScrollView>
    </Modal>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    overlay: {
      flexGrow: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: ms(18),
      backgroundColor: "rgba(7, 20, 38, 0.56)",
    },
    card: {
      width: "100%",
      maxWidth: 440,
      gap: ms(11),
      padding: ms(18),
      backgroundColor: theme.surface,
      borderRadius: ms(22),
      borderCurve: "continuous",
      boxShadow: theme.cardShadow,
    },
    iconWrap: {
      width: ms(53),
      height: ms(53),
      alignItems: "center",
      justifyContent: "center",
      alignSelf: "center",
      borderRadius: ms(28),
      backgroundColor: theme.primaryLight,
    },
    title: {
      color: theme.text,
      fontSize: ms(20),
      lineHeight: ms(26),
      fontWeight: "800",
      textAlign: "center",
    },
    description: {
      color: theme.textSecondary,
      fontSize: ms(13),
      lineHeight: ms(19),
      textAlign: "center",
    },
    codeSection: { gap: ms(7) },
    codeLabel: {
      color: theme.textSecondary,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
    errorText: { color: theme.dangerColor, fontSize: ms(12), lineHeight: ms(17) },
    changePhoneButton: {
      minHeight: ms(36),
      justifyContent: "center",
      alignItems: "center",
    },
    changePhoneText: {
      color: theme.primary,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
    laterButton: {
      minHeight: ms(40),
      alignItems: "center",
      justifyContent: "center",
    },
    laterText: {
      color: theme.textMuted,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
  });
