import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../bottom-sheet/types";
import { PressableScale } from "../../components/motion";
import { useToast } from "../../context/ToastContext";
import { useTheme } from "../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../i18n";
import { radius, spacing, typography } from "../../theme";
import type { AppTheme } from "../../types";
import { hapticTap } from "../../utils/haptics";
import { APP_ICONS, changeAppIcon, useAppIcon, type AppIconId } from "./appIconStore";
import { ms } from "../../theme/scale";

/** The app's icon on the home screen: tap one and it changes. */
export function AppIconSheet({ closeSheet }: SheetRenderProps<"appIcon">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { id: currentId } = useAppIcon();
  const [changing, setChanging] = useState<AppIconId | null>(null);

  const choose = useCallback(
    async (id: AppIconId) => {
      if (changing || id === currentId) return;
      hapticTap();
      setChanging(id);
      try {
        await changeAppIcon(id);
        showToast(t("appIcon.changed"), "success");
      } catch {
        showToast(t("appIcon.failed"), "error");
      } finally {
        setChanging(null);
      }
    },
    [changing, currentId, showToast, t],
  );

  return (
    <BottomSheetView
      style={[styles.container, { paddingBottom: Math.max(insets.bottom, 16) }]}
    >
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>{t("appIcon.title")}</Text>
          <Text style={styles.hint}>{t("appIcon.hint")}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={21} color={theme.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.grid} accessibilityRole="radiogroup">
        {APP_ICONS.map(({ id, image }) => {
          const selected = id === currentId;
          const name = t(`appIcon.names.${id}` as TranslateKey);
          return (
            <PressableScale
              key={id}
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ selected, busy: changing === id, disabled: changing !== null }}
              disabled={changing !== null}
              onPress={() => void choose(id)}
              scaleTo={0.95}
              style={[styles.option, selected && styles.optionSelected]}
            >
              <View>
                <Image source={image} style={styles.icon} />
                {changing === id ? (
                  <View style={styles.busy}>
                    <ActivityIndicator color="#FFFFFF" />
                  </View>
                ) : null}
                {selected ? (
                  <View style={styles.check}>
                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.name, selected && styles.nameSelected]} numberOfLines={1}>
                {name}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </BottomSheetView>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, gap: spacing.md },
    header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
    headerCopy: { flex: 1, minWidth: 0, gap: ms(2) },
    title: { ...typography.headingLarge, color: theme.text },
    hint: { ...typography.bodyMedium, color: theme.textSecondary },
    closeButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radius.md,
      backgroundColor: theme.inputBackground,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: ms(9) },
    option: {
      flexBasis: "30%",
      flexGrow: 1,
      alignItems: "center",
      gap: ms(7),
      paddingVertical: ms(12),
      paddingHorizontal: ms(6),
      borderRadius: ms(20),
      borderCurve: "continuous",
      borderWidth: 1.5,
      borderColor: theme.border,
    },
    optionSelected: { borderColor: theme.primary, backgroundColor: theme.primaryLight },
    icon: { width: ms(64), height: ms(64), borderRadius: ms(17) },
    busy: {
      ...StyleSheet.absoluteFillObject,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(17),
      backgroundColor: "rgba(0, 0, 0, 0.4)",
    },
    check: {
      position: "absolute",
      right: -7,
      bottom: -7,
      width: ms(24),
      height: ms(24),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(12),
      borderWidth: 2,
      borderColor: theme.surface,
      backgroundColor: theme.primaryFill,
    },
    name: { ...typography.label, color: theme.text },
    nameSelected: { color: theme.primary, fontWeight: "700" },
    pressed: { opacity: 0.7 },
  });
