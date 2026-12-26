import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useQueryClient } from "@tanstack/react-query";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import { useMoney } from "../../currency/hooks/useMoney";
import { currentConnectionProblem } from "../../offline/state/connectionNotice";
import {
  activeWarnings,
  aiErrorKey,
  aiLanguage,
  isEmptyProposal,
  openQuestion,
  otherClientNamed,
  withConnection,
  type VoiceClient,
  type VoiceProposal,
} from "../backend/aiContract";
import { parseVoice } from "../backend/aiApi";
import { noteAiFailure, useAiAvailability } from "../backend/useAiAvailability";
import { noteAiQuota, useAiLimit, useAiQuota } from "../backend/useAiQuota";
import { useVoiceRecorder, type RecordingResult } from "../hooks/useVoiceRecorder";
import { formatSeconds, VoiceWave } from "./AiVisuals";
import { AiProgressLine } from "./AiProgress";
import { canRetry, problemTitle } from "./AiProblem";
import { NoticeStrip } from "./NoticeStrip";
import { Understood, VoiceQuestion } from "./VoiceUnderstood";
import { ms } from "../../../theme/scale";

type State =
  | { kind: "idle" }
  | { kind: "thinking"; sent: boolean }
  | { kind: "filled"; proposal: VoiceProposal }
  | { kind: "error"; key: TranslateKey };

/**
 * "Speak instead of typing" in the transaction sheet: one press, say the
 * amount, what was taken and when it is paid back; the fields fill in and
 * stay editable. What was heard folds into one line that opens on a tap;
 * anything worth checking stays in view under it. Nothing is saved here.
 */
export function TransactionVoiceAssist({
  customerId,
  customerName,
  amount,
  initial,
  disabled,
  payoff,
  onFill,
  onChangeClient,
  closeSheet,
}: {
  customerId: number;
  customerName: string;
  /** The amount in the form now: editing it clears a warning about it. */
  amount: number;
  /** The form was opened by speaking: what was heard then. */
  initial?: VoiceProposal;
  disabled: boolean;
  /** All that is left is being paid, as the form stands now. */
  payoff: boolean;
  onFill(result: VoiceProposal): void;
  /** The same entry, in that customer's own form. */
  onChangeClient(client: VoiceClient, heard: VoiceProposal): void;
  closeSheet: SheetRenderProps<"transaction">["closeSheet"];
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t, locale } = useTranslation();
  const money = useMoney();
  const queryClient = useQueryClient();
  const { user, currentOrganization } = useAuth();
  const { scope } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const { voice: backend } = useAiAvailability();
  const { quota, canUse } = useAiQuota(backend);
  const { renews, upgrade } = useAiLimit(quota, closeSheet);
  const starting = useRef(false);
  const [state, setState] = useState<State>(initial ? { kind: "filled", proposal: initial } : { kind: "idle" });
  const [open, setOpen] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const understand = useCallback(
    async (result: RecordingResult) => {
      if (!result.ok) {
        if (result.reason === "cancelled") setState({ kind: "idle" });
        else setState({ kind: "error", key: result.reason === "too_short" ? "ai.errors.tooShort" : "ai.errors.micFailed" });
        return;
      }
      const controller = new AbortController();
      abort.current = controller;
      setState({ kind: "thinking", sent: false });
      try {
        const proposal = await parseVoice(result.wav, aiLanguage(locale), controller.signal, () =>
          setState((now) => (now.kind === "thinking" ? { kind: "thinking", sent: true } : now)),
        );
        noteAiQuota(queryClient, scope, proposal.quota);
        if (controller.signal.aborted) return;
        if (isEmptyProposal(proposal)) {
          hapticError();
          setState({ kind: "error", key: "ai.tx.notUnderstood" });
          return;
        }
        hapticSuccess();
        onFill(proposal);
        setOpen(false);
        setState({ kind: "filled", proposal });
      } catch (error) {
        if (controller.signal.aborted) return;
        hapticError();
        noteAiFailure(queryClient, scope, error);
        setState({ kind: "error", key: withConnection(aiErrorKey(error), currentConnectionProblem()) });
      }
    },
    [locale, onFill, queryClient, scope],
  );

  const recorder = useVoiceRecorder({ onAutoStop: (result) => void understand(result) });

  // Nothing here to speak to. What was already heard, or why it failed, stays.
  if (!backend && state.kind === "idle") return null;

  const start = async () => {
    if (disabled || starting.current) return;
    // Told before speaking, not after.
    const problem = currentConnectionProblem();
    if (problem) {
      setState({ kind: "error", key: withConnection("ai.errors.network", problem) });
      return;
    }
    hapticTap();
    starting.current = true;
    try {
      if (!(await canUse())) {
        setState({ kind: "error", key: "ai.errors.planLimit" });
        return;
      }
      const started = await recorder.start();
      if (started === "permission") setState({ kind: "error", key: "ai.errors.micPermission" });
      else if (started === "failed") setState({ kind: "error", key: "ai.errors.micFailed" });
    } finally {
      starting.current = false;
    }
  };

  if (recorder.status !== "idle") {
    return (
      <View style={[styles.box, styles.active]}>
        <VoiceWave levels={recorder.levels.slice(-16)} color={theme.primary} idleColor={theme.border} height={28} barWidth={3} />
        <Text style={styles.listening} numberOfLines={1}>
          {formatSeconds(recorder.seconds)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.cancel")}
          onPress={() => void recorder.cancel()}
          hitSlop={8}
          style={styles.iconButton}
        >
          <Ionicons name="close" size={18} color={theme.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("ai.tx.done")}
          onPress={() => void recorder.finish().then(understand)}
          style={({ pressed }) => [styles.stop, pressed && styles.pressed]}
        >
          <Ionicons name="checkmark" size={20} color="#FFFFFF" />
        </Pressable>
      </View>
    );
  }

  if (state.kind === "thinking") {
    return (
      <View style={[styles.box, styles.active]}>
        <View style={styles.flex}>
          <AiProgressLine label={t(state.sent ? "ai.progress.voiceTitle" : "ai.progress.send")} />
        </View>
      </View>
    );
  }

  if (state.kind === "error") {
    const title = problemTitle(state.key);
    const outOfPlan = state.key === "ai.errors.planLimit";
    return (
      <NoticeStrip
        title={title ? t(title) : undefined}
        text={outOfPlan && renews ? `${t(state.key)} ${renews}` : t(state.key)}
        action={
          disabled
            ? undefined
            : canRetry(state.key)
              ? { label: t("ai.tx.again"), onPress: () => void start() }
              : outOfPlan && upgrade
                ? { label: t("ai.quota.upgrade"), onPress: upgrade }
                : undefined
        }
      />
    );
  }

  if (state.kind === "filled") {
    const { proposal } = state;
    const question = openQuestion(proposal, customerId, amount);
    // The question already says it is about someone else.
    const other = question?.candidates.length ? null : otherClientNamed(proposal, customerId);
    const target = other?.client;
    const words = proposal.transcript ? `“${proposal.transcript}”` : t("ai.tx.filled");
    return (
      <View style={styles.stack}>
        {question ? (
          <VoiceQuestion
            text={question.text}
            candidates={question.candidates}
            disabled={disabled}
            onPick={(client) => {
              hapticTap();
              onChangeClient(client, proposal);
            }}
          />
        ) : null}
        <View style={styles.filled}>
          <View style={styles.line}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t("ai.voice.heard")}: ${words}`}
              accessibilityState={{ expanded: open }}
              onPress={() => {
                hapticTap();
                setOpen((now) => !now);
              }}
              style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
            >
              <Ionicons name="sparkles" size={15} color={theme.primary} />
              <Text style={[styles.words, open && styles.heard]} numberOfLines={1}>
                {open ? t("ai.voice.heard") : words}
              </Text>
              <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={theme.textSecondary} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("ai.entry.again")}
              disabled={disabled}
              onPress={() => void start()}
              style={({ pressed }) => [styles.again, pressed && styles.pressed]}
            >
              <Ionicons name="mic" size={18} color={theme.primary} />
            </Pressable>
          </View>
          {open ? (
            <View style={styles.details}>
              <Text style={styles.transcript}>{words}</Text>
              <Understood text={proposal.understood} />
              {proposal.purchaseAmount !== null && proposal.paidAmount !== null && proposal.amount === amount ? (
                <View style={styles.breakdown} accessibilityRole="summary">
                  <Row label={t("ai.voice.purchase")} value={money.format(proposal.purchaseAmount)} styles={styles} />
                  <Row label={t("ai.voice.paid")} value={`− ${money.format(proposal.paidAmount)}`} styles={styles} />
                  <View style={styles.rule} />
                  <Row label={t("ai.voice.remainder")} value={money.format(proposal.amount)} styles={styles} strong color={theme.debtColor} />
                </View>
              ) : null}
              {payoff ? (
                <View style={styles.payoff}>
                  <Ionicons name="checkmark-circle" size={18} color={theme.paymentColor} />
                  <Text style={styles.payoffText}>{t("ai.voice.payoff")}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        {other ? (
          <NoticeStrip
            text={t("ai.voice.otherCustomer", { name: other.name, current: customerName })}
            action={
              target && !disabled
                ? {
                    label: t("ai.voice.change"),
                    onPress: () => onChangeClient(target, proposal),
                  }
                : undefined
            }
          />
        ) : null}
        {activeWarnings(proposal.warnings, proposal.amount, amount).map((warning) => (
          <NoticeStrip key={warning} text={t(`ai.voice.warnings.${warning}`)} />
        ))}
        {proposal.notes.map((line) => (
          <NoticeStrip key={line} text={line} />
        ))}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={t("ai.tx.hint")}
      disabled={disabled}
      onPress={() => void start()}
      style={({ pressed }) => [styles.box, styles.idle, pressed && styles.pressed]}
    >
      <View style={styles.micDot}>
        <Ionicons name="mic" size={17} color="#FFFFFF" />
      </View>
      <View style={styles.flex}>
        <Text style={styles.idleTitle}>{t("ai.tx.title")}</Text>
        <Text style={styles.idleHint} numberOfLines={2}>{t("ai.tx.hint")}</Text>
      </View>
      {quota ? (
        <Text style={[styles.left, quota.remaining === 0 && styles.none]} numberOfLines={1}>
          {t("ai.quota.left", { count: quota.remaining })}
        </Text>
      ) : null}
    </Pressable>
  );
}

function Row({ label, value, styles, strong, color }: { label: string; value: string; styles: ReturnType<typeof createStyles>; strong?: boolean; color?: string }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, strong && styles.rowStrong]}>{label}</Text>
      <Text style={[styles.rowValue, strong && styles.rowStrong, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    stack: { gap: ms(7) },
    breakdown: { gap: ms(5), padding: ms(11), borderRadius: ms(14), borderWidth: 1, borderColor: theme.border, backgroundColor: theme.surface },
    row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: ms(9) },
    rowLabel: { fontSize: ms(13.5), color: theme.textSecondary },
    rowValue: { fontSize: ms(14), fontWeight: "600", color: theme.text, fontVariant: ["tabular-nums"] },
    rowStrong: { fontSize: ms(15), fontWeight: "800", color: theme.text },
    rule: { height: StyleSheet.hairlineWidth, backgroundColor: theme.border, marginVertical: ms(2) },
    payoff: { flexDirection: "row", alignItems: "center", gap: ms(7), paddingHorizontal: ms(11), paddingVertical: ms(8), borderRadius: ms(12), backgroundColor: theme.paymentBg },
    payoffText: { flex: 1, fontSize: ms(13.5), fontWeight: "600", color: theme.text },
    box: {
      flexDirection: "row",
      alignItems: "center",
      gap: ms(9),
      minHeight: ms(47),
      paddingHorizontal: ms(11),
      paddingVertical: ms(7),
      borderRadius: ms(14),
    },
    idle: { borderWidth: 1, borderStyle: "dashed", borderColor: theme.primary, backgroundColor: theme.primaryLight },
    active: { borderWidth: 1, borderColor: theme.primary, backgroundColor: theme.surface },
    filled: { borderRadius: ms(12), backgroundColor: theme.primaryLight },
    line: { flexDirection: "row", alignItems: "center" },
    toggle: { flex: 1, minWidth: 0, minHeight: ms(42), flexDirection: "row", alignItems: "center", gap: ms(7), paddingLeft: ms(11), paddingRight: ms(4) },
    words: { flex: 1, fontSize: ms(13.5), color: theme.text },
    details: { gap: ms(7), paddingHorizontal: ms(11), paddingBottom: ms(10) },
    flex: { flex: 1, minWidth: 0 },
    micDot: {
      width: ms(32),
      height: ms(32),
      borderRadius: ms(17),
      backgroundColor: theme.primaryFill,
      alignItems: "center",
      justifyContent: "center",
    },
    idleTitle: { fontSize: ms(14), fontWeight: "700", color: theme.primary },
    idleHint: { fontSize: ms(12), color: theme.textSecondary, marginTop: ms(1) },
    left: { fontSize: ms(12), fontWeight: "700", color: theme.textSecondary, fontVariant: ["tabular-nums"] },
    none: { color: theme.warningColor },
    listening: { flex: 1, fontSize: ms(14), fontWeight: "700", color: theme.textSecondary, fontVariant: ["tabular-nums"] },
    iconButton: { width: ms(34), height: ms(34), alignItems: "center", justifyContent: "center" },
    stop: {
      width: ms(38),
      height: ms(38),
      borderRadius: ms(20),
      backgroundColor: theme.primaryFill,
      alignItems: "center",
      justifyContent: "center",
    },
    heard: { fontWeight: "700", color: theme.primary },
    transcript: { fontSize: ms(13.5), lineHeight: ms(18), color: theme.text },
    again: { width: ms(42), height: ms(42), alignItems: "center", justifyContent: "center" },
    pressed: { opacity: 0.85 },
  });
