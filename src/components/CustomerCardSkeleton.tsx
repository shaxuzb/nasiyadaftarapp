import React from "react";
import { View, StyleSheet } from "react-native";
import { Pulse } from "./motion";
import { useTheme } from "../hooks/useTheme";
import { radius } from "../theme";
import { ms } from "../theme/scale";

export function CustomerCardSkeleton() {
  const theme = useTheme();

  return (
    <Pulse
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <View style={styles.row}>
        <View
          style={[styles.avatar, { backgroundColor: theme.inputBackground }]}
        />
        <View style={styles.info}>
          <View
            style={[
              styles.line,
              { width: "55%", backgroundColor: theme.inputBackground },
            ]}
          />
          <View
            style={[
              styles.line,
              {
                width: "40%",
                backgroundColor: theme.inputBackground,
                marginTop: 8,
              },
            ]}
          />
        </View>
      </View>
    </Pulse>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.lg,
    marginBottom: ms(11),
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: ms(11),
    paddingVertical: ms(12),
  },
  avatar: {
    width: ms(43),
    height: ms(43),
    borderRadius: radius.full,
    marginRight: ms(11),
  },
  info: { flex: 1 },
  line: {
    height: ms(12),
    borderRadius: ms(6),
  },
});
