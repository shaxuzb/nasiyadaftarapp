import React, { useMemo, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { Appear } from "../../../components/motion/Appear";
import { Pulse } from "../../../components/motion/Pulse";
import { useApp } from "../../../context/AppContext";
import { useThemeContext } from "../../../context/ThemeContext";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { isCustomerBlacklisted } from "../../clients/utils/blacklist";
import { CustomerInsightBody } from "../../clients/components/CustomerInsightSheet";
import { useCustomerInsight } from "../../clients/hooks/useCustomerInsight";
import { useMoney } from "../../currency/hooks/useMoney";
import { AiProblem, canRetry } from "../components/AiProblem";
import { AiProgressLine } from "../components/AiProgress";
import { AiMark } from "../components/AiVisuals";
import { AnalysisFigures, ContactButtons } from "./AnalysisFigures";
import { AI_TONES, aiLanguage, isUnreachable, readableAmounts, shownTone, splitLead, type AiTone, type AnalysisOverview, type AnalysisText } from "./aiContract";
import { OverdueList } from "./OverdueList";
import { useContact } from "./useContact";
import { useOverdueClients } from "./useOverdueClients";
import { useAiLimit, useAiQuota } from "./useAiQuota";
import { useAiTone } from "./useAiTone";
import { useDebtAnalysis } from "./useDebtAnalysis";
import { ms } from "../../../theme/scale";

/**
 * A customer's or the whole shop's debts: what the assistant makes of them and
 * what to do, then the figures, where they are going and who to talk to. While
 * it writes, only its part waits; when it cannot, that is said there plainly.
 * Information, not a verdict: the shop owner decides who gets credit.
 */
export function DebtAnalysisSheet({ props, closeSheet }: SheetRenderProps<"debtAnalysis">) {
  const { theme, resolvedScheme } = useThemeContext();
  const dark = resolvedScheme === "dark";
  const styles = useMemo(() => createStyles(theme, dark), [theme, dark]);
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { target } = props;
  const { metrics, overview, text, stage, error, retry, again, asking, againNote } = useDebtAnalysis(target);
  const { quota } = useAiQuota();
  const { renews, upgrade } = useAiLimit(quota, closeSheet);
  // The server cannot be asked: what the phone knows about the customer itself.
  const { getCustomerById } = useApp();
  const customer = target.kind === "client" && !metrics && isUnreachable(error) ? getCustomerById(target.id) : undefined;
  const ownSummary = useCustomerInsight(customer?.id ?? 0, customer ? isCustomerBlacklisted(customer) : false);
  const outOfPlan = error === "ai.errors.planLimit";
  const shop = target.kind === "shop";
  const contact = useContact(closeSheet);
  const money = useMoney();
  const [chosen, choose] = useAiTone();
  // The list opens inside this sheet, so going back is where it was left.
  const [listing, setListing] = useState(false);
  const manyLate = shop && (metrics?.overdueDebtorCount ?? 0) > 1;
  const { first: priority } = useOverdueClients("priority", manyLate);

  const tones = text?.tones ?? null;
  const tone = tones ? shownTone(tones, chosen) : null;
  const words = (tone && tones?.[tone]) || (text ? { title: "", summary: text.summary, action: "", forecast: "" } : null);
  const say = (line: string) => {
    const read = readableAmounts(line, money.currencyCode, money.format);
    return read.charAt(0).toUpperCase() + read.slice(1);
  };

  const problem = error ? (
    <AiProblem
      problem={error}
      detail={outOfPlan ? renews : null}
      action={
        canRetry(error)
          ? { label: t("ai.analysis.retry"), onPress: retry }
          : outOfPlan && upgrade
            ? { label: t("ai.quota.upgrade"), icon: "diamond-outline", onPress: upgrade }
            : undefined
      }
    />
  ) : null;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        {listing ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.back")} onPress={() => setListing(false)} style={styles.back}>
            <Ionicons name="arrow-back" size={23} color={theme.text} />
          </Pressable>
        ) : null}
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
          {listing ? t("ai.analysis.listTitle") : target.kind === "client" ? target.name : t("ai.analysis.shopTitle")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={theme.textSecondary} />
        </Pressable>
      </View>

      {listing ? <OverdueList contact={contact} onBack={() => setListing(false)} /> : null}
      <BottomSheetScrollView
        style={listing ? styles.hidden : undefined}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {stage ? (
          <Hero overview={overview} title={null} styles={styles} theme={theme}>
            <AiProgressLine label={t(metrics ? "ai.analysis.writing" : "ai.progress.collect")} />
            <Pulse style={styles.lines}>
              <View style={styles.bone} />
              <View style={[styles.bone, { width: "65%" }]} />
              <View style={[styles.bone, styles.block]} />
            </Pulse>
            <Text style={styles.small}>{t("ai.progress.keep")}</Text>
          </Hero>
        ) : null}

        {text && words && !stage ? (
          <Appear>
            <Hero overview={overview} title={t("ai.analysis.words")} styles={styles} theme={theme}>
              <Said title={say(words.title)} summary={say(words.summary)} styles={styles} />
              <Advice lines={words.action ? [say(words.action)] : tones ? [] : text.recommendations.map(say)} styles={styles} />
              {text.template ? <Text style={styles.small}>{t("ai.analysis.template")}</Text> : null}
              {tones && tone ? <Tones tones={tones} tone={tone} onChoose={choose} styles={styles} /> : null}
            </Hero>
          </Appear>
        ) : null}

        {problem && overview?.level ? (
          // How things stand is known even when the assistant is silent.
          <Hero overview={overview} title={t("ai.analysis.words")} styles={styles} theme={theme}>{problem}</Hero>
        ) : problem}

        {customer && ownSummary ? (
          <>
            <Text style={styles.own} accessibilityRole="header">{t("insight.title")}</Text>
            <CustomerInsightBody insight={ownSummary} balance={customer.currentBalance} />
          </>
        ) : null}

        {target.kind === "client" && metrics ? (
          <ContactButtons id={target.id} phone={target.phone} contact={contact} sms={metrics.totalDebt > 0} />
        ) : null}

        {metrics ? (
          <AnalysisFigures
            metrics={metrics}
            overview={overview}
            shop={shop}
            outlook={words?.forecast && !stage ? say(words.forecast) : ""}
            contact={contact}
            priorityCount={priority?.counts.priority || null}
            onOpenList={() => setListing(true)}
          />
        ) : null}

        {/* The figures come in a second or two: their places are held till then. */}
        {stage && !metrics ? (
          <Pulse style={styles.lines}>
            <View style={styles.pair}>
              <View style={[styles.bone, styles.wait, styles.tileBone]} />
              <View style={[styles.bone, styles.wait, styles.tileBone]} />
            </View>
            <View style={[styles.bone, styles.wait, styles.cardBone]} />
          </Pulse>
        ) : null}

        {text && !stage ? (
          <View style={styles.again}>
            <View style={styles.againRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: asking, disabled: asking }}
                disabled={asking}
                onPress={again}
                style={({ pressed }) => [styles.againButton, (pressed || asking) && styles.dim]}
              >
                {asking ? (
                  <ActivityIndicator size="small" color={theme.primary} />
                ) : (
                  <Ionicons name="refresh" size={18} color={theme.primary} />
                )}
                <Text style={styles.againText}>{t("ai.analysis.again")}</Text>
              </Pressable>
              {quota ? <Text style={styles.small}>{t("ai.quota.left", { count: quota.remaining })}</Text> : null}
            </View>
            {againNote ? (
              <Text style={styles.againNote} accessibilityLiveRegion="polite">
                {t(againNote === "same" ? "ai.analysis.same" : againNote)}
              </Text>
            ) : null}
          </View>
        ) : null}
        {text && !stage ? <Text style={styles.note}>{text.disclaimer || t("ai.analysis.disclaimer")}</Text> : null}
      </BottomSheetScrollView>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

/** The assistant's card: a warm one, green when all is well. The badge says how things stand. */
function Hero({
  overview,
  title,
  styles,
  theme,
  children,
}: {
  overview: AnalysisOverview | null;
  /** Null while it works: the moving sign takes this place, and the badge comes with the words. */
  title: string | null;
  styles: Styles;
  theme: AppTheme;
  children: ReactNode;
}) {
  const { t, locale } = useTranslation();
  const level = overview?.level;
  const look = level ? levelLook(theme)[level] : null;
  // The server writes two languages; the others have the app's own word.
  const levelText = level ? (aiLanguage(locale) === locale && overview.levelText) || t(`ai.analysis.${level}`) : "";
  return (
    <View style={[styles.hero, { backgroundColor: look?.background ?? theme.primaryLight }]}>
      {title ? (
        <View style={styles.heroHead}>
          <AiMark size={34} />
          <Text style={[styles.heroTitle, styles.flex]} accessibilityRole="header">{title}</Text>
          {look ? (
            <View style={[styles.level, { backgroundColor: look.color }]}>
              <Text style={styles.levelText}>{levelText}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const levelLook = (theme: AppTheme) => ({
  good: { color: theme.paymentColor, background: theme.paymentBg },
  attention: { color: theme.warningColor, background: theme.warningBg },
  danger: { color: theme.debtColor, background: theme.warningBg },
});

/** The point in one line, then what explains it. An answer without a title gives its first sentence. */
function Said({ title, summary, styles }: { title: string; summary: string; styles: Styles }) {
  const [lead, rest] = title ? [title, summary] : splitLead(summary);
  return (
    <View style={styles.said}>
      <Text style={styles.summary}>{lead}</Text>
      {rest ? <Text style={styles.rest}>{rest}</Text> : null}
    </View>
  );
}

function Advice({ lines, styles }: { lines: string[]; styles: Styles }) {
  const { t } = useTranslation();
  if (!lines.length) return null;
  return (
    <View style={styles.advice}>
      <Text style={styles.adviceTitle}>{t("ai.analysis.advice")}</Text>
      {lines.map((line, index) => (
        <Text key={index} style={styles.adviceText}>{lines.length > 1 ? `${index + 1}. ${line}` : line}</Text>
      ))}
    </View>
  );
}

/** The same summary said another way: nothing is asked of the server. */
function Tones({
  tones,
  tone,
  onChoose,
  styles,
}: {
  tones: NonNullable<AnalysisText["tones"]>;
  tone: AiTone;
  onChoose(tone: AiTone): void;
  styles: Styles;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.tones} accessibilityRole="radiogroup" accessibilityLabel={t("ai.analysis.tone")}>
      {AI_TONES.map((item) => {
        const on = item === tone;
        const off = !tones[item];
        return (
          <Pressable
            key={item}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, disabled: off }}
            disabled={off}
            onPress={() => onChoose(item)}
            style={[styles.tone, on && styles.toneOn, off && styles.toneOff]}
          >
            <Text style={[styles.toneText, on && styles.toneTextOn]} numberOfLines={1}>{t(`ai.analysis.${item}`)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (theme: AppTheme, dark: boolean) => {
  // A lighter patch on the coloured card: white by day, a faint veil by night.
  const patch = dark ? "rgba(255, 255, 255, 0.08)" : theme.surface;
  const line = dark ? "rgba(255, 255, 255, 0.14)" : "rgba(60, 40, 0, 0.09)";
  return StyleSheet.create({
    root: { flex: 1 },
    flex: { flex: 1, minWidth: 0 },
    header: { flexDirection: "row", alignItems: "center", gap: ms(9), paddingLeft: ms(18), paddingRight: ms(10), paddingBottom: ms(2) },
    title: { flex: 1, minWidth: 0, fontSize: ms(20), lineHeight: ms(26), fontWeight: "700", color: theme.text },
    back: { width: ms(44), height: ms(44), marginLeft: -ms(12), marginRight: -ms(9), alignItems: "center", justifyContent: "center" },
    hidden: { display: "none" },
    close: { width: ms(44), height: ms(44), alignItems: "center", justifyContent: "center" },
    content: { paddingHorizontal: ms(18), paddingTop: ms(4), gap: ms(14) },
    hero: { gap: ms(12), padding: ms(16), borderRadius: ms(24) },
    heroHead: { flexDirection: "row", alignItems: "center", gap: ms(10) },
    heroTitle: { fontSize: ms(15), lineHeight: ms(20), fontWeight: "700", color: theme.text },
    level: { flexShrink: 1, paddingHorizontal: ms(11), paddingVertical: ms(5), borderRadius: ms(14) },
    // The page colour is the light one by day and the dark one by night: it reads on every level.
    levelText: { fontSize: ms(13), lineHeight: ms(18), fontWeight: "700", color: theme.background },
    bone: { height: ms(12), borderRadius: ms(6), backgroundColor: patch },
    block: { height: ms(44), borderRadius: ms(14) },
    pair: { flexDirection: "row", gap: ms(8) },
    tileBone: { flex: 1, height: ms(88), borderRadius: ms(16) },
    cardBone: { height: ms(150), borderRadius: ms(20) },
    wait: { backgroundColor: theme.inputBackground },
    lines: { gap: ms(10) },
    said: { gap: ms(6) },
    summary: { fontSize: ms(20), lineHeight: ms(27), fontWeight: "700", color: theme.text },
    rest: { fontSize: ms(15), lineHeight: ms(22), color: theme.text },
    own: { fontSize: ms(16), fontWeight: "800", color: theme.text },
    small: { fontSize: ms(13), lineHeight: ms(18), color: theme.textSecondary },
    advice: { gap: ms(3), paddingTop: ms(11), borderTopWidth: 1, borderTopColor: line },
    adviceTitle: { fontSize: ms(13), lineHeight: ms(18), fontWeight: "700", color: theme.warningColor },
    adviceText: { fontSize: ms(15), lineHeight: ms(22), color: theme.text },
    tones: { flexDirection: "row", padding: ms(3), borderRadius: ms(13), backgroundColor: dark ? "rgba(0, 0, 0, 0.32)" : line },
    tone: { flex: 1, minHeight: ms(42), alignItems: "center", justifyContent: "center", paddingHorizontal: ms(6), borderRadius: ms(11) },
    toneOn: { backgroundColor: dark ? "rgba(255, 255, 255, 0.2)" : theme.surface },
    toneOff: { opacity: 0.4 },
    toneText: { fontSize: ms(14), fontWeight: "600", color: theme.textSecondary },
    toneTextOn: { color: theme.text },
    again: { gap: ms(2), marginTop: -ms(10) },
    againRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: ms(10) },
    againButton: { flexShrink: 1, minHeight: ms(46), flexDirection: "row", alignItems: "center", gap: ms(8) },
    againText: { flexShrink: 1, fontSize: ms(15), fontWeight: "600", color: theme.primary },
    againNote: { fontSize: ms(13), lineHeight: ms(18), color: theme.text },
    dim: { opacity: 0.7 },
    note: { fontSize: ms(12), lineHeight: ms(17), color: theme.textSecondary, textAlign: "center" },
  });
};
