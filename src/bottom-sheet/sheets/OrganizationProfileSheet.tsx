import React, { useEffect, useMemo, useState } from "react";
import { getOrganizationNameError } from "../../modules/organization/utils/organizationNameError";
import {
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";

import { AppInput } from "../../components/AppInput";
import { PrimaryButton } from "../../components/PrimaryButton";
import { useTheme } from "../../hooks/useTheme";
import { useTranslation } from "../../i18n";
import type { AppTheme } from "../../types";
import type { SheetRenderProps } from "../types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ms } from "../../theme/scale";

export function OrganizationProfileSheet({
  closeSheet,
  setDismissLocked,
  props,
}: SheetRenderProps<"organizationProfile">) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState(props.organization.name);
  const [address, setAddress] = useState(props.organization.address ?? "");
  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(() =>
    Platform.OS === "android" ? Keyboard.isVisible() : false,
  );

  useEffect(() => {
    setDismissLocked(saving);
    return () => setDismissLocked(false);
  }, [saving, setDismissLocked]);

  useEffect(() => {
    if (Platform.OS !== "android") return undefined;

    const showSubscription = Keyboard.addListener("keyboardDidShow", () => {
      setKeyboardVisible(true);
    });
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardVisible(false);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  async function handleSave() {
    const normalizedName = name.trim();
    if (!normalizedName) {
      setNameError(t("organization.nameError"));
      return;
    }

    setSaving(true);
    try {
      await props.onSubmit({
        name: normalizedName,
        address: address.trim(),
      });
      Keyboard.dismiss();
      // The sheet is still locked against dismissal at this point: `saving`
      // only turns off in `finally`, after this line, and a locked sheet
      // ignores closeSheet(). Unlock first, then close.
      setDismissLocked(false);
      closeSheet();
    } catch (error) {
      // Parent callback owns API error presentation, but for a refused
      // name, shown here under the field.
      setNameError(getOrganizationNameError(error) ?? undefined);
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheetScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        {
          paddingBottom: keyboardVisible ? 0 : insets.bottom,
        },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
      bounces={false}
    >
      <View style={styles.header}>
        <View style={styles.headerIcon}>
          <Ionicons name="business-outline" size={22} color={theme.primary} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>{t("profile.organizationSection")}</Text>
          <Text style={styles.description} numberOfLines={2}>
            {props.organization.name}
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          disabled={saving}
          onPress={() => closeSheet()}
          style={styles.closeButton}
        >
          <Ionicons name="close" size={21} color={theme.textSecondary} />
        </TouchableOpacity>
      </View>

      <AppInput
        variant="sheet"
        label={t("organization.nameLabel")}
        value={name}
        onChangeText={(value) => {
          setName(value);
          if (nameError) setNameError(undefined);
        }}
        placeholder={t("organization.namePlaceholder")}
        iconName="business-outline"
        autoCapitalize="words"
        returnKeyType="next"
        error={nameError}
      />

      <AppInput
        variant="sheet"
        label={t("organization.addressLabel")}
        value={address}
        onChangeText={setAddress}
        placeholder={t("organization.addressPlaceholder")}
        iconName="location-outline"
        autoCapitalize="sentences"
        returnKeyType="done"
      />

      <View style={styles.actions}>
        <PrimaryButton
          label={t("common.save")}
          onPress={() => void handleSave()}
          loading={saving}
          disabled={saving}
        />
        <TouchableOpacity
          accessibilityRole="button"
          disabled={saving}
          onPress={() => closeSheet()}
          style={styles.cancelButton}
        >
          <Text style={styles.cancelText}>{t("common.cancel")}</Text>
        </TouchableOpacity>
      </View>
    </BottomSheetScrollView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    scroll: { flexGrow: 0 },
    content: {
      paddingHorizontal: ms(14),
      paddingTop: ms(4),
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      marginBottom: ms(11),
    },
    headerIcon: {
      width: ms(41),
      height: ms(41),
      borderRadius: ms(15),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.primaryLight,
    },
    headerCopy: { flex: 1, minWidth: 0, gap: ms(2) },
    title: {
      color: theme.text,
      fontSize: ms(18),
      lineHeight: ms(24),
      fontWeight: "800",
    },
    description: {
      color: theme.textSecondary,
      fontSize: ms(12),
      lineHeight: ms(17),
    },
    closeButton: {
      width: ms(41),
      height: ms(41),
      borderRadius: ms(14),
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.inputBackground,
    },
    actions: { gap: ms(7), marginTop: ms(7) },
    cancelButton: {
      minHeight: ms(42),
      alignItems: "center",
      justifyContent: "center",
    },
    cancelText: {
      color: theme.textMuted,
      fontSize: ms(13),
      lineHeight: ms(18),
      fontWeight: "700",
    },
  });
