import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme, RootStackParamList } from "../../../types";
import { useOrganizationAccess } from "../hooks/useOrganizationAccess";
import { useOrganizationRole } from "../hooks/useOrganizationRole";
import { ms } from "../../../theme/scale";

/**
 * Over a shop in "faqat ko'rish" mode: why nothing can be written here, and the
 * way out. The owner gets "Premium" (the plans screen); staff are told it is the
 * owner's plan. Nothing at all in a shop that works.
 */
export function ReadOnlyBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { readOnly } = useOrganizationAccess();
  const { isOwner } = useOrganizationRole();
  if (!readOnly) return null;

  const canOpenPlans =
    isOwner && (navigation.getState()?.routeNames.includes("Subscription") ?? false);
  const text = isOwner ? t("readOnly.ownerText") : t("readOnly.staffText");

  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel={`${t("readOnly.title")}. ${text}`}
      style={[styles.banner, style]}
    >
      <View style={styles.icon}>
        <Ionicons name="lock-closed" size={18} color={theme.warningColor} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{t("readOnly.title")}</Text>
        <Text style={styles.text}>{text}</Text>
      </View>
      {canOpenPlans ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate("Subscription")}
          hitSlop={6}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Ionicons name="diamond-outline" size={14} color="#FFFFFF" />
          <Text style={styles.actionText}>{t("readOnly.action")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      marginHorizontal: ms(14),
      marginBottom: ms(7),
      paddingHorizontal: ms(11),
      paddingVertical: ms(9),
      borderRadius: ms(16),
      borderWidth: 1,
      borderColor: `${theme.warningColor}66`,
      backgroundColor: `${theme.warningColor}14`,
    },
    icon: {
      width: ms(32),
      height: ms(32),
      flexShrink: 0,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(11),
      backgroundColor: `${theme.warningColor}22`,
    },
    copy: { flex: 1, minWidth: 0, gap: ms(1) },
    title: { color: theme.text, fontSize: ms(13), lineHeight: ms(17), fontWeight: "800" },
    text: { color: theme.textSecondary, fontSize: ms(12), lineHeight: ms(16) },
    action: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(4),
      minHeight: ms(34),
      paddingHorizontal: ms(10),
      borderRadius: ms(11),
      backgroundColor: theme.primaryFill,
    },
    actionText: { color: "#FFFFFF", fontSize: ms(12), fontWeight: "800" },
    pressed: { opacity: 0.75 },
  });
