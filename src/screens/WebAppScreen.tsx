import React, { useCallback, useMemo } from "react";
import { Pressable, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import * as Clipboard from "expo-clipboard";
import { SafeAreaView } from "react-native-safe-area-context";

import { Appear, PressableScale } from "../components/motion";
import { useToast } from "../context/ToastContext";
import { useTheme } from "../hooks/useTheme";
import { useTranslation } from "../i18n";
import { WEB_APP_HOST, WEB_APP_URL } from "../modules/web-app/webApp";
import { spacing, typography } from "../theme";
import { ms } from "../theme/scale";
import type { AppTheme } from "../types";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** The chips on the dark card. */
const HERO_TINT = "rgba(255, 255, 255, 0.12)";

/** Tells the owner the book opens on a computer too, and how to get there. */
export function WebAppScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { showToast } = useToast();

  const copy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(WEB_APP_URL);
      showToast(t("webApp.copied"), "success");
    } catch {
      showToast(t("errors.generic"), "error");
    }
  }, [showToast, t]);

  // To one's own Telegram, say, so it is a tap away on the computer.
  const send = useCallback(async () => {
    try {
      await Share.share({ message: t("webApp.shareMessage", { url: WEB_APP_URL }) });
    } catch {
      showToast(t("errors.generic"), "error");
    }
  }, [showToast, t]);

  const steps: ReadonlyArray<{ title: string; hint: string }> = [
    { title: t("webApp.step1Title"), hint: t("webApp.step1Hint") },
    { title: t("webApp.step2Title"), hint: WEB_APP_HOST },
    { title: t("webApp.step3Title"), hint: t("webApp.step3Hint") },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.back")}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {t("webApp.screenTitle")}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Appear style={styles.hero}>
          <Text style={styles.heroTitle}>{t("webApp.heroTitle")}</Text>
          <Text style={styles.heroText}>{t("webApp.heroText")}</Text>
          <LaptopPicture />
          <View style={styles.perks}>
            <Perk icon="sync-outline" label={t("webApp.perkSync")} />
            <Perk icon="globe-outline" label={t("webApp.perkBrowser")} />
          </View>
        </Appear>

        <Appear order={1} style={styles.card}>
          <Text style={styles.cardLabel}>{t("webApp.addressLabel")}</Text>
          <View style={styles.addressRow}>
            <Text selectable style={styles.address} numberOfLines={1} ellipsizeMode="middle">
              {WEB_APP_HOST}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("webApp.copy")}
              onPress={() => void copy()}
              style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}
            >
              <Ionicons name="copy-outline" size={20} color={theme.primary} />
            </Pressable>
          </View>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={t("webApp.send")}
            accessibilityHint={t("webApp.sendHint")}
            onPress={() => void send()}
            style={styles.sendButton}
          >
            <Ionicons name="paper-plane-outline" size={20} color="#FFFFFF" />
            <Text style={styles.sendText} numberOfLines={1}>
              {t("webApp.send")}
            </Text>
          </PressableScale>
          <Text style={styles.sendHint}>{t("webApp.sendHint")}</Text>
        </Appear>

        <Appear order={2} style={styles.group}>
          <Text style={styles.sectionTitle}>{t("webApp.stepsTitle")}</Text>
          <View style={styles.stepsCard}>
            {steps.map((step, index) => (
              <View key={step.title} style={[styles.step, index > 0 && styles.stepLine]}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>{index + 1}</Text>
                </View>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepHint}>{step.hint}</Text>
                </View>
              </View>
            ))}
          </View>
        </Appear>
      </ScrollView>
    </SafeAreaView>
  );
}

function Perk({ icon, label }: { icon: IconName; label: string }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.perk}>
      <Ionicons name={icon} size={15} color="#FFFFFF" />
      <Text style={styles.perkText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const LAPTOP_ROWS = [
  { width: 58, amount: "1 200 000", owes: true },
  { width: 44, amount: "350 000", owes: true },
  { width: 66, amount: "0", owes: false },
  { width: 50, amount: "780 000", owes: true },
];

/** A laptop showing the customers list: the same book, on a bigger screen. */
function LaptopPicture() {
  const { t } = useTranslation();
  return (
    <View style={laptop.wrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={laptop.lid}>
        <View style={laptop.screen}>
          <View style={laptop.sidebar}>
            <View style={[laptop.bar, laptop.barActive]} />
            <View style={laptop.bar} />
            <View style={laptop.bar} />
            <View style={laptop.bar} />
          </View>
          <View style={laptop.main}>
            <Text style={laptop.heading} numberOfLines={1}>{t("customers.screenTitle")}</Text>
            <View style={laptop.list}>
              {LAPTOP_ROWS.map((row, index) => (
                <View key={row.amount} style={[laptop.row, index > 0 && laptop.rowLine]}>
                  <View style={laptop.avatar} />
                  <View style={[laptop.name, { width: ms(row.width) }]} />
                  <Text style={[laptop.amount, { color: row.owes ? "#C81E1E" : "#0D7A3E" }]}>
                    {row.amount}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>
      <View style={laptop.base}>
        <View style={laptop.notch} />
      </View>
    </View>
  );
}

// The picture keeps its own light colours in both themes, as a real screen would.
const laptop = StyleSheet.create({
  wrap: { alignSelf: "center", width: ms(236), marginTop: ms(16) },
  lid: { paddingTop: ms(7), paddingHorizontal: ms(7), borderTopLeftRadius: ms(10), borderTopRightRadius: ms(10), backgroundColor: "#0F1724" },
  screen: { height: ms(118), flexDirection: "row", overflow: "hidden", borderTopLeftRadius: ms(4), borderTopRightRadius: ms(4), backgroundColor: "#F4F7FB" },
  sidebar: { width: ms(46), gap: ms(6), paddingVertical: ms(8), paddingHorizontal: ms(6), backgroundColor: "#092A59" },
  bar: { height: ms(5), borderRadius: ms(3), backgroundColor: "rgba(255, 255, 255, 0.25)" },
  barActive: { backgroundColor: "#4C82F0" },
  main: { flex: 1, paddingVertical: ms(8), paddingHorizontal: ms(9) },
  heading: { color: "#0A1B33", fontSize: ms(9), fontWeight: "800" },
  list: { marginTop: ms(5), paddingHorizontal: ms(6), borderRadius: ms(5), backgroundColor: "#FFFFFF" },
  row: { flexDirection: "row", alignItems: "center", gap: ms(5), paddingVertical: ms(4) },
  rowLine: { borderTopWidth: 1, borderTopColor: "rgba(10, 27, 51, 0.08)" },
  avatar: { width: ms(12), height: ms(12), borderRadius: ms(6), backgroundColor: "#D6E3FB" },
  name: { height: ms(5), borderRadius: ms(3), backgroundColor: "#C9D4E3" },
  amount: { marginLeft: "auto", fontSize: ms(8), fontWeight: "800" },
  base: { height: ms(9), marginHorizontal: -ms(14), alignItems: "center", borderBottomLeftRadius: ms(9), borderBottomRightRadius: ms(9), backgroundColor: "#C9D4E3" },
  notch: { width: ms(44), height: ms(4), borderBottomLeftRadius: ms(4), borderBottomRightRadius: ms(4), backgroundColor: "#AEBBCD" },
});

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: theme.background },
    header: {
      minHeight: ms(49),
      flexDirection: "row",
      alignItems: "center",
      gap: ms(11),
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
    },
    backButton: {
      width: ms(41),
      height: ms(41),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    title: { flex: 1, minWidth: 0, color: theme.text, fontSize: ms(20), lineHeight: ms(26), fontWeight: "800" },
    content: { paddingHorizontal: spacing.md, paddingTop: ms(11), paddingBottom: spacing.xl, gap: ms(11) },
    hero: { padding: ms(16), borderRadius: ms(24), borderCurve: "continuous", backgroundColor: theme.hero },
    heroTitle: { color: "#FFFFFF", fontSize: ms(20), lineHeight: ms(26), fontWeight: "800" },
    heroText: { ...typography.bodyMedium, marginTop: ms(6), fontSize: ms(14), lineHeight: ms(20), color: theme.heroText },
    perks: { flexDirection: "row", flexWrap: "wrap", gap: ms(8), marginTop: ms(16) },
    perk: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(6),
      paddingVertical: ms(6),
      paddingHorizontal: ms(10),
      borderRadius: 999,
      backgroundColor: HERO_TINT,
    },
    perkText: { color: "#FFFFFF", fontSize: ms(13), lineHeight: ms(17), fontWeight: "700" },
    card: {
      padding: ms(14),
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(20),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    cardLabel: { color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(17), fontWeight: "700" },
    addressRow: { flexDirection: "row", alignItems: "center", gap: ms(8), marginTop: ms(8) },
    address: {
      flex: 1,
      minWidth: 0,
      minHeight: ms(46),
      paddingHorizontal: ms(14),
      borderRadius: ms(14),
      overflow: "hidden",
      backgroundColor: theme.inputBackground,
      color: theme.text,
      fontSize: ms(16),
      lineHeight: ms(46),
      fontWeight: "800",
    },
    copyButton: {
      width: ms(46),
      height: ms(46),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(14),
      borderCurve: "continuous",
      backgroundColor: theme.primaryLight,
    },
    sendButton: {
      minHeight: ms(46),
      marginTop: ms(12),
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: ms(8),
      paddingHorizontal: spacing.md,
      borderRadius: ms(14),
      borderCurve: "continuous",
      backgroundColor: theme.primaryFill,
    },
    sendText: { flexShrink: 1, color: "#FFFFFF", fontSize: ms(16), lineHeight: ms(21), fontWeight: "700" },
    sendHint: { marginTop: ms(8), color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(18), textAlign: "center" },
    group: { marginTop: ms(9), gap: ms(7) },
    sectionTitle: { ...typography.label, paddingHorizontal: ms(4), color: theme.textSecondary, fontWeight: "700" },
    stepsCard: {
      overflow: "hidden",
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: ms(20),
      borderCurve: "continuous",
      backgroundColor: theme.surface,
    },
    step: { minHeight: ms(58), flexDirection: "row", alignItems: "center", gap: ms(12), paddingVertical: ms(8), paddingHorizontal: ms(14) },
    stepLine: { borderTopWidth: 1, borderTopColor: theme.border },
    stepNumber: {
      width: ms(30),
      height: ms(30),
      alignItems: "center",
      justifyContent: "center",
      borderRadius: ms(15),
      backgroundColor: theme.primaryLight,
    },
    stepNumberText: { color: theme.primary, fontSize: ms(14), fontWeight: "800" },
    stepCopy: { flex: 1, minWidth: 0, gap: ms(2) },
    stepTitle: { color: theme.text, fontSize: ms(15), lineHeight: ms(20), fontWeight: "700" },
    stepHint: { color: theme.textSecondary, fontSize: ms(13), lineHeight: ms(18) },
    pressed: { opacity: 0.7 },
  });
