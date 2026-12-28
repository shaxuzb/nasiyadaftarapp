import React, { ReactNode } from "react";
import { View, StyleSheet, ScrollViewProps } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTheme } from "../hooks/useTheme";
import { spacing } from "../theme";

interface Props extends ScrollViewProps {
  children: ReactNode;
  scrollable?: boolean;
  padded?: boolean;
  /** Behind the status bar, when the screen starts with a coloured header. */
  safeAreaColor?: string;
}

export function ScreenContainer({
  children,
  scrollable = true,
  padded = true,
  safeAreaColor,
  style,
  ...rest
}: Props) {
  const theme = useTheme();

  const inner = <View style={[padded && styles.inner, style]}>{children}</View>;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: safeAreaColor ?? theme.background }]}
      edges={["left", "right", "top"]}
    >
      {scrollable ? (
        <KeyboardAwareScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          bottomOffset={24}
          extraKeyboardSpace={16}
          {...rest}
        >
          {inner}
        </KeyboardAwareScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
  },
  inner: {
    padding: spacing.md,
  },
});
