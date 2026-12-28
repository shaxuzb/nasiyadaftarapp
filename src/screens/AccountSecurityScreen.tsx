import { VideoLessonButton } from "../modules/video-lessons/components/VideoLessonEntry";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { NativeStackScreenProps } from "@react-navigation/native-stack";
import { SafeAreaView } from "react-native-safe-area-context";

import { DeleteAccountSection } from "../modules/account/components/DeleteAccountSection";
import {
  getGoogleSignInErrorKey,
  requestGoogleIdToken,
} from "../modules/auth/services/googleSignInService";
import {
  AppleSignInFlowError,
  isAppleSignInAvailable,
  requestAppleCredential,
} from "../modules/auth/services/appleSignInService";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useConfirmDialog } from "../context/ConfirmDialogContext";
import { useTheme } from "../hooks/useTheme";
import { AppTheme, RootStackParamList } from "../types";
import { getLocalizedApiErrorMessage, useTranslation } from "../i18n";
import { useAppLock } from "@/modules/pin-auth/context/AppLockContext";
import { translatePinError } from "../modules/pin-auth/utils/pinErrors";
import { ms } from "../theme/scale";

type Props = NativeStackScreenProps<RootStackParamList, "AccountSecurity">;
type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface ActionRowProps {
  icon: IconName;
  iconColor: string;
  iconBackground: string;
  title: string;
  description: string;
  onPress: () => void;
  isLast?: boolean;
  loading?: boolean;
}

function ActionRow({
  icon,
  iconColor,
  iconBackground,
  title,
  description,
  onPress,
  isLast,
  loading,
}: ActionRowProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        !isLast && styles.rowBorder,
        pressed && styles.pressed,
        loading && styles.disabled,
      ]}
    >
      <View style={[styles.actionIcon, { backgroundColor: iconBackground }]}>
        <Ionicons name={icon} size={19} color={iconColor} />
      </View>
      <View style={styles.actionCopy}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionDescription} numberOfLines={2}>
          {description}
        </Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={theme.primary} />
      ) : (
        <Ionicons name="chevron-forward" size={20} color={theme.textMuted} />
      )}
    </Pressable>
  );
}

interface ToggleRowProps {
  icon: IconName;
  iconColor: string;
  iconBackground: string;
  title: string;
  description: string;
  value: boolean;
  disabled?: boolean;
  onPress: () => void;
  isLast?: boolean;
}

function ToggleRow({
  icon,
  iconColor,
  iconBackground,
  title,
  description,
  value,
  disabled,
  onPress,
  isLast,
}: ToggleRowProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionRow,
        !isLast && styles.rowBorder,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <View style={[styles.actionIcon, { backgroundColor: iconBackground }]}>
        <Ionicons name={icon} size={19} color={iconColor} />
      </View>
      <View style={styles.actionCopy}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionDescription} numberOfLines={2}>
          {description}
        </Text>
      </View>
      <View
        style={[
          styles.toggleTrack,
          value && { backgroundColor: theme.primaryFill },
          disabled && styles.disabled,
        ]}
      >
        <View style={[styles.toggleThumb, value && styles.toggleThumbActive]} />
      </View>
    </Pressable>
  );
}

export function AccountSecurityScreen({ navigation }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const {
    user,
    linkGoogleAccount,
    linkAppleAccount,
  } = useAuth();
  const {
    pinEnabled,
    biometric,
    biometricEnabled,
    setBiometricEnabled,
    removePin,
    startPinSetup,
    lockNow,
  } = useAppLock();
  const { showToast } = useToast();
  const { confirm } = useConfirmDialog();
  const [providerLoading, setProviderLoading] = useState<
    "google" | "apple" | null
  >(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);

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

  const handlePinRemove = useCallback(async () => {
    const accepted = await confirm({
      title: t("security.pinDeleteTitle"),
      message: t("security.pinDeleteMessage"),
      confirmText: t("common.delete"),
      cancelText: t("common.cancel"),
      variant: "danger",
    });
    if (!accepted) return;
    const result = await removePin();
    showToast(
      result.success
        ? t("security.deletedPin")
        : translatePinError(t, result.code, "security.deletePinError"),
      result.success ? "success" : "error",
    );
  }, [confirm, removePin, showToast, t]);

  const handleGoogleRequest = useCallback(async () => {
    if (providerLoading) return;
    setProviderLoading("google");
    try {
      const idToken = await requestGoogleIdToken();
      await linkGoogleAccount(idToken);
      showToast(t("security.googleUpdated"), "success");
    } catch (error) {
      showToast(
        getLocalizedApiErrorMessage(error, getGoogleSignInErrorKey(error), t),
        "error",
      );
    } finally {
      setProviderLoading(null);
    }
  }, [linkGoogleAccount, providerLoading, showToast, t]);

  const handleAppleRequest = useCallback(async () => {
    if (providerLoading) return;

    setProviderLoading("apple");
    try {
      const credential = await requestAppleCredential();
      await linkAppleAccount(credential.identityToken);
      showToast(t("security.appleUpdated"), "success");
    } catch (error) {
      if (
        error instanceof AppleSignInFlowError &&
        error.reason === "cancelled"
      ) {
        return;
      }
      showToast(
        getLocalizedApiErrorMessage(error, "errors.generic", t),
        "error",
      );
    } finally {
      setProviderLoading(null);
    }
  }, [linkAppleAccount, providerLoading, showToast, t]);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="arrow-back" size={23} color={theme.text} />
        </Pressable>
        <VideoLessonButton code="account_security" />
        <View style={styles.headerCopy}>
          <Text style={styles.screenTitle}>{t("security.screenTitle")}</Text>
          <Text style={styles.screenSubtitle}>
            {t("security.screenSubtitle")}
          </Text>
        </View>
      </View>

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.summaryCard}>
          <View style={styles.summaryIcon}>
            <Ionicons
              name="shield-checkmark-outline"
              size={22}
              color={theme.primary}
            />
          </View>
          <View style={styles.summaryCopy}>
            <Text style={styles.summaryTitle}>
              {t("security.summaryTitle")}
            </Text>
            <Text style={styles.summaryDescription}>
              {t("security.summaryDescription")}
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t("security.pinSection")}</Text>
        <View style={styles.card}>
          {pinEnabled ? (
            <>
              <ToggleRow
                icon={biometric?.icon ?? "finger-print-outline"}
                iconColor={theme.primary}
                iconBackground={theme.primaryLight}
                title={
                  biometric?.label === "Barmoq izi"
                    ? t("security.fingerprint")
                    : (biometric?.label ?? t("security.biometric"))
                }
                description={
                  biometric?.available
                    ? t("security.biometricDescription")
                    : t("security.biometricUnavailable")
                }
                value={biometricEnabled}
                disabled={!biometric?.available || biometricLoading}
                onPress={() => {
                  setBiometricLoading(true);
                  void setBiometricEnabled(!biometricEnabled)
                    .then((result) => {
                      if (!result.success)
                        showToast(
                          translatePinError(
                            t,
                            result.code,
                            "security.biometricChangeError",
                          ),
                          "error",
                        );
                      else
                        showToast(
                          biometricEnabled
                            ? t("security.biometricDisabled")
                            : t("security.biometricEnabled"),
                          "success",
                        );
                    })
                    .finally(() => setBiometricLoading(false));
                }}
              />
              <ActionRow
                icon="create-outline"
                iconColor={theme.primary}
                iconBackground={theme.inputBackground}
                title={t("security.pinChange")}
                description={t("security.pinChangeDescription")}
                onPress={() => navigation.navigate("PinChange")}
              />
              <ActionRow
                icon="trash-outline"
                iconColor={theme.dangerColor}
                iconBackground={theme.debtBg}
                title={t("security.pinDelete")}
                description={t("security.pinDeleteDescription")}
                onPress={handlePinRemove}
                isLast
              />
            </>
          ) : (
            <ActionRow
              icon="key-outline"
              iconColor={theme.primary}
              iconBackground={theme.primaryLight}
              title={t("security.pinSetup")}
              description={t("security.pinSetupDescription")}
              onPress={startPinSetup}
              isLast
            />
          )}
        </View>

        <Text style={styles.sectionTitle}>{t("security.providersSection")}</Text>
        <View style={styles.card}>
          <ActionRow
            icon="logo-google"
            iconColor={theme.dangerColor}
            iconBackground={theme.debtBg}
            title={t("security.googleAccount")}
            description={
              user?.hasGoogleAccount
                ? (user.email ?? t("security.googleLinked"))
                : t("security.googleLink")
            }
            onPress={() => {
              void handleGoogleRequest();
            }}
            loading={providerLoading === "google"}
            isLast={Platform.OS !== "ios" || !appleAvailable}
          />
          {Platform.OS === "ios" && appleAvailable ? (
            <ActionRow
              icon="logo-apple"
              iconColor={theme.text}
              iconBackground={theme.inputBackground}
              title={t("security.appleAccount")}
              description={
                user?.hasAppleAccount
                  ? t("security.appleLinked")
                  : t("security.appleLink")
              }
              onPress={() => {
                void handleAppleRequest();
              }}
              loading={providerLoading === "apple"}
              isLast
            />
          ) : null}
        </View>

        {pinEnabled ? (
          <>
            <Text style={styles.sectionTitle}>
              {t("security.appLockSection")}
            </Text>
            <View style={styles.card}>
              <ActionRow
                icon="lock-closed-outline"
                iconColor={theme.primary}
                iconBackground={theme.primaryLight}
                title={t("security.appLock")}
                description={t("security.appLockDescription")}
                onPress={lockNow}
                isLast
              />
            </View>
          </>
        ) : null}

        <DeleteAccountSection />
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      paddingHorizontal: ms(14),
      paddingTop: ms(9),
      paddingBottom: ms(11),
    },
    backButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(14),
      backgroundColor: theme.surface,
    },
    headerCopy: { minWidth: 0, flex: 1, gap: ms(2) },
    screenTitle: {
      color: theme.text,
      fontSize: ms(22),
      lineHeight: ms(28),
      fontWeight: "800",
    },
    screenSubtitle: {
      color: theme.textSecondary,
      fontSize: ms(12),
      lineHeight: ms(17),
    },
    content: { paddingHorizontal: ms(14), paddingBottom: ms(25), gap: ms(11) },
    summaryCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(10),
      padding: ms(12),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(18),
      backgroundColor: theme.surface,
      boxShadow: theme.cardShadow,
    },
    summaryIcon: {
      width: ms(39),
      height: ms(39),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      backgroundColor: theme.primaryLight,
    },
    summaryCopy: { minWidth: 0, flex: 1, gap: ms(2) },
    summaryTitle: {
      color: theme.text,
      fontSize: ms(14),
      lineHeight: ms(19),
      fontWeight: "800",
    },
    summaryDescription: {
      color: theme.textSecondary,
      fontSize: ms(12),
      lineHeight: ms(16),
    },
    sectionTitle: {
      marginTop: ms(4),
      color: theme.text,
      fontSize: ms(15),
      lineHeight: ms(20),
      fontWeight: "800",
    },
    card: {
      overflow: "hidden",
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(18),
      backgroundColor: theme.surface,
      boxShadow: theme.cardShadow,
    },
    actionRow: {
      minHeight: ms(65),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(10),
      paddingHorizontal: ms(11),
      paddingVertical: ms(9),
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: theme.border },
    actionIcon: {
      width: ms(38),
      height: ms(38),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(13),
    },
    actionCopy: { minWidth: 0, flex: 1, gap: ms(2) },
    actionTitle: {
      color: theme.text,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "800",
    },
    actionDescription: { color: theme.textMuted, fontSize: ms(12), lineHeight: ms(16) },
    toggleTrack: {
      width: ms(45),
      height: ms(28),
      padding: ms(3),
      justifyContent: "center",
      borderRadius: ms(14),
      backgroundColor: theme.border,
    },
    toggleThumb: {
      width: ms(22),
      height: ms(22),
      borderRadius: ms(11),
      backgroundColor: theme.surface,
      boxShadow: theme.cardShadow,
    },
    toggleThumbActive: { alignSelf: "flex-end" },
    formCard: {
      gap: ms(11),
      padding: ms(12),
      borderWidth: 1,
      borderColor: theme.primary,
      borderRadius: ms(18),
      backgroundColor: theme.surface,
      boxShadow: theme.cardShadow,
    },
    formHeader: { flexDirection: "row", alignItems: "center", gap: ms(8) },
    formIcon: {
      width: ms(36),
      height: ms(36),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(12),
      backgroundColor: theme.primaryLight,
    },
    formCopy: { minWidth: 0, flex: 1, gap: ms(1) },
    formTitle: {
      color: theme.text,
      fontSize: ms(14),
      lineHeight: ms(19),
      fontWeight: "800",
    },
    formDescription: { color: theme.textMuted, fontSize: ms(12), lineHeight: ms(16) },
    closeButton: {
      width: ms(38),
      height: ms(38),
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.72 },
    disabled: { opacity: 0.58 },
  });
