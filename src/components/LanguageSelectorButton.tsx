import React, { useCallback, useMemo } from "react";
import { Pressable, StyleSheet, Text } from "react-native";

import { useBottomSheet } from "../bottom-sheet";
import { useTranslation } from "../i18n";
import { radius, spacing, typography } from "../theme";
import { useTheme } from "../hooks/useTheme";
import { flagOf } from "../modules/phone/utils/phoneNumber";
import { getSetupLanguage } from "../modules/setup/data/setupOptions";
import { ms } from "../theme/scale";

export const LanguageSelectorButton = React.memo(
  function LanguageSelectorButton({ onHero = false }: { onHero?: boolean }) {
    const theme = useTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const { locale, t } = useTranslation();
    const { openSheet } = useBottomSheet();

    const handlePress = useCallback(() => {
      openSheet("language", {});
    }, [openSheet]);

    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("auth.language")}
        accessibilityHint={t("auth.chooseLanguage")}
        onPress={handlePress}
        style={({ pressed }) => [styles.button, onHero && styles.buttonOnHero, pressed && styles.pressed]}
      >
        {/* The language in use, by its flag, as in the profile. */}
        <Text style={styles.flag}>{flagOf(getSetupLanguage(locale).flag)}</Text>
        <Text style={[styles.label, onHero && styles.labelOnHero]}>{locale.toUpperCase()}</Text>
      </Pressable>
    );
  },
);

const createStyles = (theme: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    button: {
      minWidth: ms(60),
      minHeight: ms(42),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      borderRadius: ms(14),
      borderCurve: "continuous",
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    // On the dark header of the sign-in screen.
    buttonOnHero: { borderColor: "transparent", backgroundColor: "rgba(255, 255, 255, 0.12)" },
    labelOnHero: { color: "#FFFFFF" },
    label: {
      ...typography.caption,
      color: theme.text,
      fontWeight: "800",
    },
    flag: { fontSize: ms(17), lineHeight: ms(22) },
    pressed: { opacity: 0.72 },
  });
