import React from "react";
import {
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
} from "react-native";
import { PressableScale } from "./motion";
import { useTheme } from "../hooks/useTheme";
import { spacing, typography } from "../theme";
import { ms } from "../theme/scale";

interface Props {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "outline" | "danger";
  style?: ViewStyle;
}

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style,
}: Props) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const bgColor =
    variant === "primary"
      ? theme.primaryFill
      : variant === "danger"
        ? theme.dangerFill
        : "transparent";

  const textColor = variant === "outline" ? theme.primary : "#fff";

  const borderColor = variant === "outline" ? theme.primary : "transparent";

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{
        disabled: Boolean(isDisabled),
        busy: Boolean(loading),
      }}
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.btn,
        {
          backgroundColor: bgColor,
          borderColor,
          opacity: isDisabled ? 0.6 : 1,
        },
        variant === "outline" && styles.outline,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} size="small" />
      ) : (
        <Text
          style={[typography.headingSmall, styles.label, { color: textColor }]}
        >
          {label}
        </Text>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: ms(47),
    borderRadius: ms(16),
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  outline: {
    borderWidth: 1.5,
  },
  label: {
    fontSize: ms(16),
    fontWeight: "700",
  },
});
