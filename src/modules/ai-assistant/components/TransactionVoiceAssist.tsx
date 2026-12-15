import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useApp } from "../../../context/AppContext";
import { useAuth } from "../../../context/AuthContext";
import { getCurrentNetworkStatus } from "../../../core/network/networkState";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type TranslateKey } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import { useMoney } from "../../currency/hooks/useMoney";
import {
  activeWarnings,
  isEmptyProposal,
  otherClientNamed,
  type VoiceProposal,
} from "../backend/aiContract";
import { transactionFormFor } from "../backend/openTransaction";
import { speechErrorKey, understandSpeech } from "../backend/understandSpeech";
import { noteAiFailure, useAiAvailability } from "../backend/useAiAvailability";
import { isAssistantConfigured } from "../config";
import { useVoiceRecorder, type RecordingResult } from "../hooks/useVoiceRecorder";
import { formatSeconds, VoiceWave } from "./AiVisuals";
import { NoticeStrip } from "./NoticeStrip";

type State =
  | { kind: "idle" }
  | { kind: "thinking" }
  | { kind: "filled"; proposal: VoiceProposal }
  | { kind: "error"; key: TranslateKey };

/**
 * "Speak instead of typing" in the transaction sheet: one press, say the
 * amount, what was taken and when it is paid back; the fields fill in and
 * stay editable. What was heard stays on view, with anything worth checking
 * under it. Nothing is saved here.
 */
export function TransactionVoiceAssist({
  customerId,
  customerName,
  amount,
  initial,
  disabled,
  onFill,
  closeSheet,
  openSheet,
}: {
  customerId: number;
  customerName: string;
  /** The amount in the form now: editing it clears a warning about it. */
  amount: number;
  /** The form was opened by speaking: what was heard then. */
  initial?: VoiceProposal;
  disabled: boolean;
  onFill(result: VoiceProposal): void;
  closeSheet: SheetRenderProps<"transaction">["closeSheet"];
  openSheet: SheetRenderProps<"transaction">["openSheet"];
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t, locale } = useTranslation();
  const money = useMoney();
  const { getCustomerById } = useApp();
  const queryClient = useQueryClient();
  const { user, currentOrganization } = useAuth();
  const { scope } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const { voice: backend } = useAiAvailability();
  const [state, setState] = useState<State>(initial ? { kind: "filled", proposal: initial } : { kind: "idle" });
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
      setState({ kind: "thinking" });
      try {
        const proposal = await understandSpeech({
          backend,
          wav: result.wav,
          locale,
          currencyLabel: money.label,
          customerName,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (isEmptyProposal(proposal)) {
          hapticError();
          setState({ kind: "error", key: "ai.tx.notUnderstood" });
          return;
        }
        hapticSuccess();
        onFill(proposal);
        setState({ kind: "filled", proposal });
      } catch (error) {
        if (controller.signal.aborted) return;
        hapticError();
        if (backend) noteAiFailure(queryClient, scope, error);
        setState({ kind: "error", key: speechErrorKey(error) });
      }
    },
    [backend, customerName, locale, money.label, onFill, queryClient, scope],
  );

  const recorder = useVoiceRecorder({ onAutoStop: (result) => void understand(result) });

  // Nothing here to speak to. What was already heard, or why it failed, stays.
  if (!backend && !isAssistantConfigured() && state.kind === "idle") return null;

  const start = async () => {
    if (disabled) return;
    if (getCurrentNetworkStatus() === "offline") {
      setState({ kind: "error", key: "ai.errors.offline" });
      return;
    }
    hapticTap();
    const started = await recorder.start();
    if (started === "permission") setState({ kind: "error", key: "ai.errors.micPermission" });
    else if (started === "failed") setState({ kind: "error", key: "ai.errors.micFailed" });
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
        <ActivityIndicator color={theme.primary} />
        <Text style={styles.listening}>{t("ai.tx.thinking")}</Text>
      </View>
    );
  }

  if (state.kind === "error") {
    return (
      <NoticeStrip
        text={t(state.key)}
        action={disabled ? undefined : { label: t("ai.tx.again"), onPress: () => void start() }}
      />
    );
  }

  if (state.kind === "filled") {
    const { proposal } = state;
    const other = otherClientNamed(proposal, customerId);
    const target = other?.client;
    return (
      <View style={styles.stack}>
        <View style={[styles.box, styles.filled]}>
          <View style={styles.flex}>
            <Text style={styles.heard}>{t("ai.voice.heard")}</Text>
            <Text style={styles.transcript} numberOfLines={3}>
              {proposal.transcript ? `“${proposal.transcript}”` : t("ai.tx.filled")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ai.entry.again")}
            disabled={disabled}
            onPress={() => void start()}
            hitSlop={4}
            style={({ pressed }) => [styles.again, pressed && styles.pressed]}
          >
            <Ionicons name="mic" size={19} color={theme.primary} />
          </Pressable>
        </View>
        {other ? (
          <NoticeStrip
            text={t("ai.voice.otherCustomer", { name: other.name, current: customerName })}
            action={
              target && !disabled
                ? {
                    label: t("ai.voice.change"),
                    // The same entry, in that customer's own form.
                    onPress: () =>
                      closeSheet(() =>
                        openSheet("transaction", transactionFormFor(target, getCustomerById(target.id), proposal)),
                      ),
                  }
                : undefined
            }
          />
        ) : null}
        {activeWarnings(proposal.warnings, proposal.amount, amount).map((warning) => (
          <NoticeStrip key={warning} text={t(`ai.voice.warnings.${warning}`)} />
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
        <Text style={styles.idleHint} numberOfLines={1}>{t("ai.tx.hint")}</Text>
      </View>
    </Pressable>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    stack: { gap: 8 },
    box: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 52,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 14,
    },
    idle: { borderWidth: 1, borderStyle: "dashed", borderColor: theme.primary, backgroundColor: theme.primaryLight },
    active: { borderWidth: 1, borderColor: theme.primary, backgroundColor: theme.surface },
    filled: { backgroundColor: theme.primaryLight, paddingRight: 6 },
    flex: { flex: 1, minWidth: 0 },
    micDot: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: theme.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    idleTitle: { fontSize: 14, fontWeight: "700", color: theme.primary },
    idleHint: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    listening: { flex: 1, fontSize: 14, fontWeight: "700", color: theme.textSecondary, fontVariant: ["tabular-nums"] },
    iconButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    stop: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: theme.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    heard: { fontSize: 11.5, fontWeight: "700", color: theme.primary },
    transcript: { fontSize: 13.5, lineHeight: 18, color: theme.text, marginTop: 1 },
    again: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.surface,
    },
    pressed: { opacity: 0.85 },
  });
