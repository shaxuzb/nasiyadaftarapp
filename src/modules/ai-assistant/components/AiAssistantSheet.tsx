import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BottomSheetScrollView, type BottomSheetScrollViewMethods } from "@gorhom/bottom-sheet";
import { KeyboardEvents } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SheetRenderProps } from "../../../bottom-sheet/types";
import { useTheme } from "../../../hooks/useTheme";
import { useTranslation, type Locale, type TranslateKey } from "../../../i18n";
import { useToast } from "../../../context/ToastContext";
import type { AppTheme } from "../../../types";
import { hapticError, hapticSuccess } from "../../../utils/haptics";
import { openAssistantScreen } from "../services/assistantRoutes";
import { getCurrentNetworkStatus } from "../../../core/network/networkState";
import { isCustomerBlacklisted } from "../../clients/utils/blacklist";
import type { Customer } from "../../clients/types";
import { isAssistantConfigured } from "../config";
import { AssistantSession } from "../services/assistantAgent";
import { GeminiError } from "../services/gemini";
import { bytesToBase64 } from "../utils/base64";
import { useAssistantEnvironment } from "../hooks/useAssistantEnvironment";
import { useVoiceRecorder, type RecordingResult } from "../hooks/useVoiceRecorder";
import type { AssistantInput, AssistantReply, AssistantScreen, TransactionProposal } from "../types";
import { AiMark } from "./AiVisuals";
import { KeyboardSpacer } from "./KeyboardSpacer";
import { AssistantCardView } from "./AssistantCards";
import { AssistantComposer } from "./AssistantComposer";
import { ProposalCard, type ProposalOutcome } from "./ProposalCard";
import { setLiveMode } from "../live/liveAssistantStore";
import { WakeWordToggle } from "../wake/WakeWordToggle";
import { AiActionCard } from "../backend/AiActionCard";
import { useAiAvailability } from "../backend/useAiAvailability";

type Message =
  | { id: string; role: "user"; text: string; voiceSeconds?: number }
  | { id: string; role: "assistant"; reply: AssistantReply; outcome?: ProposalOutcome; undoLocale?: Locale }
  | { id: string; role: "notice"; text: string; tone: "error" | "info" };

type Tone = "debt" | "payment" | "info";
const EXAMPLES: { key: TranslateKey; icon: React.ComponentProps<typeof Ionicons>["name"]; tone: Tone }[] = [
  { key: "ai.examples.debt", icon: "add", tone: "debt" },
  { key: "ai.examples.payment", icon: "remove", tone: "payment" },
  { key: "ai.examples.total", icon: "wallet-outline", tone: "info" },
  { key: "ai.examples.due", icon: "calendar-outline", tone: "info" },
];

let nextId = 0;
const newId = () => `m${++nextId}`;

export function AiAssistantSheet({ closeSheet, openSheet }: SheetRenderProps<"aiAssistant">) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t, locale, setLocale } = useTranslation();
  const { showToast } = useToast();
  const env = useAssistantEnvironment();
  const session = useRef(new AssistantSession());
  const abort = useRef<AbortController | null>(null);
  const scrollRef = useRef<BottomSheetScrollViewMethods>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const configured = isAssistantConfigured();
  const { voice: voiceEntry } = useAiAvailability();
  const insets = useSafeAreaInsets();

  const push = useCallback((message: Message) => {
    setMessages((current) => [...current, message]);
  }, []);
  const notice = useCallback(
    (key: TranslateKey, tone: "error" | "info" = "error") => push({ id: newId(), role: "notice", text: t(key), tone }),
    [push, t],
  );

  // The keyboard takes the bottom of the chat: keep the last message in view.
  useEffect(() => {
    const show = KeyboardEvents.addListener("keyboardDidShow", () => scrollRef.current?.scrollToEnd({ animated: true }));
    return () => show.remove();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [messages, thinking]);

  useEffect(() => () => abort.current?.abort(), []);

  const go = useCallback(
    (screen: AssistantScreen, customerId?: number, params?: Record<string, unknown>) => {
      closeSheet(() => {
        if (!openAssistantScreen(screen, customerId, params)) {
          showToast(t("ai.errors.screenUnavailable"), "info");
        }
      });
    },
    [closeSheet, showToast, t],
  );

  const handleReply = useCallback(
    (reply: AssistantReply) => {
      switch (reply.kind) {
        case "answer":
        case "proposal":
          push({ id: newId(), role: "assistant", reply });
          return;
        case "navigate":
          push({ id: newId(), role: "assistant", reply });
          go(reply.screen, reply.customerId);
          return;
        case "language": {
          const previous = locale;
          push({ id: newId(), role: "assistant", reply, undoLocale: previous === reply.locale ? undefined : previous });
          if (previous !== reply.locale) setLocale(reply.locale);
          hapticSuccess();
          return;
        }
        case "sms":
          push({ id: newId(), role: "assistant", reply });
          showToast(t("ai.actions.smsReady", { name: reply.customer.fullName }), "info");
          go("sms", undefined, { preselectedIds: [reply.customer.id] });
          return;
      }
    },
    [go, locale, push, setLocale, showToast, t],
  );

  const ask = useCallback(
    async (input: AssistantInput) => {
      if (!configured) {
        notice("ai.errors.notConfigured");
        return;
      }
      if (getCurrentNetworkStatus() === "offline") {
        notice("ai.errors.offline");
        return;
      }
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setThinking(true);
      try {
        const reply = await session.current.send(input, env.data, env.context, controller.signal);
        if (controller.signal.aborted) return;
        // A voice message shows what was heard, so a mistake is seen at once.
        if ("audioWavBase64" in input && reply.transcript) {
          setMessages((current) => {
            const copy = [...current];
            for (let index = copy.length - 1; index >= 0; index--) {
              const message = copy[index];
              if (message.role === "user" && message.voiceSeconds !== undefined && !message.text) {
                copy[index] = { ...message, text: reply.transcript ?? "" };
                break;
              }
            }
            return copy;
          });
        }
        handleReply(reply);
      } catch (error) {
        if (controller.signal.aborted) return;
        hapticError();
        const kind = error instanceof GeminiError ? error.kind : "unknown";
        notice(kind === "quota" ? "ai.errors.quota" : kind === "busy" ? "ai.errors.busy" : kind === "network" ? "ai.errors.network" : "ai.errors.failed");
      } finally {
        if (abort.current === controller) {
          abort.current = null;
          setThinking(false);
        }
      }
    },
    [configured, env.context, env.data, handleReply, notice],
  );

  const onRecording = useCallback(
    (result: RecordingResult) => {
      if (!result.ok) {
        if (result.reason === "too_short") notice("ai.errors.tooShort", "info");
        else if (result.reason === "failed") notice("ai.errors.micFailed");
        return;
      }
      push({ id: newId(), role: "user", text: "", voiceSeconds: Math.round(result.seconds) });
      void ask({ audioWavBase64: bytesToBase64(result.wav) });
    },
    [ask, notice, push],
  );

  const recorder = useVoiceRecorder({ onAutoStop: onRecording });

  const startVoice = useCallback(async () => {
    if (!configured) {
      notice("ai.errors.notConfigured");
      return;
    }
    const started = await recorder.start();
    if (started === "permission") notice("ai.errors.micPermission");
    else if (started === "failed") notice("ai.errors.micFailed");
  }, [configured, notice, recorder]);

  const finishVoice = useCallback(async () => {
    onRecording(await recorder.finish());
  }, [onRecording, recorder]);

  const sendText = useCallback(
    (text: string) => {
      push({ id: newId(), role: "user", text });
      void ask({ text });
    },
    [ask, push],
  );

  const restart = useCallback(() => {
    abort.current?.abort();
    session.current.reset();
    setMessages([]);
    setThinking(false);
  }, []);

  const setOutcome = useCallback((id: string, outcome: ProposalOutcome) => {
    setMessages((current) => current.map((message) => (message.id === id && message.role === "assistant" ? { ...message, outcome } : message)));
  }, []);

  const openTransaction = useCallback(
    (customer: Customer, proposal?: TransactionProposal) => {
      closeSheet(() =>
        openSheet("transaction", {
          customerId: customer.id,
          type: proposal?.type ?? "debt",
          customerName: customer.fullName,
          customerPhone: customer.phone,
          isBlacklisted: isCustomerBlacklisted(customer),
          currentBalance: customer.currentBalance,
          ...(proposal
            ? { prefill: { amount: proposal.amount, note: proposal.note, dueDate: proposal.dueDate } }
            : {}),
        }),
      );
    },
    [closeSheet, openSheet],
  );

  const cardActions = useMemo(
    () => ({
      readOnly: env.context.readOnly,
      onOpenCustomer: (customerId: number) => go("customer", customerId),
      onWrite: (customer: Customer) => openTransaction(customer),
      onShowAll: (kind: "due_today" | "overdue" | "top_debtors" | "today") =>
        kind === "due_today" ? go("due_today") : go("customers"),
    }),
    [env.context.readOnly, go, openTransaction],
  );

  const subtitle =
    recorder.status !== "idle"
      ? t("ai.sheet.listening")
      : thinking
        ? t("ai.sheet.thinking")
        : t("ai.sheet.subtitle");

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <AiMark size={34} />
        <View style={styles.flex}>
          <Text style={styles.title}>{t("ai.sheet.title")}</Text>
          <Text style={[styles.subtitle, (thinking || recorder.status !== "idle") && { color: theme.primary }]}>
            {subtitle}
          </Text>
        </View>
        {configured ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ai.live.open")}
            onPress={() => {
              void recorder.cancel();
              // The talk lives over the whole app; this sheet is not needed under it.
              closeSheet(() => setLiveMode("open"));
            }}
            hitSlop={6}
            style={({ pressed }) => [styles.livePill, pressed && styles.pressed]}
          >
            <Ionicons name="radio-outline" size={15} color={theme.primary} />
            <Text style={styles.livePillText}>{t("ai.live.short")}</Text>
          </Pressable>
        ) : null}
        {messages.length ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ai.sheet.newChat")}
            onPress={restart}
            hitSlop={6}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="refresh" size={17} color={theme.textSecondary} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          onPress={() => closeSheet()}
          hitSlop={6}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="close" size={19} color={theme.textSecondary} />
        </Pressable>
      </View>

      <BottomSheetScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.messages}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.bubble, styles.assistantBubble]}>
          <Text style={styles.bubbleText}>{t("ai.sheet.greeting")}</Text>
        </View>
        {messages.length === 0 && voiceEntry ? (
          <AiActionCard
            icon="mic"
            title={t("ai.entry.open")}
            hint={t("ai.entry.openHint")}
            onPress={() => {
              void recorder.cancel();
              closeSheet(() => openSheet("voiceEntry", {}));
            }}
          />
        ) : null}
        {messages.length === 0 ? (
          <View style={styles.examples}>
            <Text style={styles.overline}>{t("ai.sheet.examples")}</Text>
            {EXAMPLES.map((example) => {
              const color =
                example.tone === "debt" ? theme.debtColor : example.tone === "payment" ? theme.paymentColor : theme.primary;
              const background =
                example.tone === "debt" ? theme.debtBg : example.tone === "payment" ? theme.paymentBg : theme.primaryLight;
              return (
                <Pressable
                  key={example.key}
                  accessibilityRole="button"
                  disabled={thinking}
                  onPress={() => sendText(t(example.key))}
                  style={({ pressed }) => [styles.example, pressed && styles.examplePressed]}
                >
                  <View style={[styles.exampleIcon, { backgroundColor: background }]}>
                    <Ionicons name={example.icon} size={15} color={color} />
                  </View>
                  <Text style={styles.exampleText} numberOfLines={2}>
                    {t(example.key)}
                  </Text>
                  <Ionicons name="arrow-up-outline" size={15} color={theme.textMuted} style={styles.exampleArrow} />
                </Pressable>
              );
            })}
            {configured ? <WakeWordToggle /> : null}
          </View>
        ) : null}

        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <View key={message.id} style={[styles.bubble, styles.userBubble]}>
                {message.voiceSeconds !== undefined ? (
                  <View style={styles.voiceLine}>
                    <Ionicons name="mic" size={13} color="rgba(255,255,255,0.85)" />
                    <Text style={styles.voiceMeta}>{t("ai.sheet.voice", { seconds: message.voiceSeconds })}</Text>
                  </View>
                ) : null}
                {message.text ? (
                  <Text style={styles.userText}>
                    {message.voiceSeconds !== undefined ? `“${message.text}”` : message.text}
                  </Text>
                ) : null}
              </View>
            );
          }
          if (message.role === "notice") {
            return (
              <View key={message.id} style={[styles.notice, message.tone === "error" && styles.noticeError]}>
                <Ionicons
                  name={message.tone === "error" ? "alert-circle-outline" : "information-circle-outline"}
                  size={18}
                  color={message.tone === "error" ? theme.dangerColor : theme.textSecondary}
                />
                <Text style={styles.noticeText}>{message.text}</Text>
              </View>
            );
          }
          const { reply } = message;
          return (
            <View key={message.id} style={styles.assistantBlock}>
              {reply.text ? (
                <View style={[styles.bubble, styles.assistantBubble]}>
                  <Text style={styles.bubbleText}>{reply.text}</Text>
                </View>
              ) : null}
              {reply.kind === "answer" && reply.card ? <AssistantCardView card={reply.card} actions={cardActions} /> : null}
              {reply.kind === "proposal" ? (
                <ProposalCard
                  proposal={reply.proposal}
                  outcome={message.outcome}
                  onOutcome={(outcome) => setOutcome(message.id, outcome)}
                  onEdit={(customer, proposal) => openTransaction(customer, proposal)}
                />
              ) : null}
              {reply.kind === "language" && message.undoLocale ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    if (message.undoLocale) setLocale(message.undoLocale);
                    setMessages((current) =>
                      current.map((item) => (item.id === message.id && item.role === "assistant" ? { ...item, undoLocale: undefined } : item)),
                    );
                  }}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                >
                  <Ionicons name="arrow-undo" size={15} color={theme.primary} />
                  <Text style={styles.chipText}>{t("common.cancel")}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}

        {thinking ? (
          <View style={[styles.bubble, styles.assistantBubble, styles.typing]}>
            <Text style={styles.typingText}>{t("ai.sheet.thinking")}</Text>
          </View>
        ) : null}
      </BottomSheetScrollView>

      <AssistantComposer
        status={recorder.status}
        levels={recorder.levels}
        seconds={recorder.seconds}
        thinking={thinking}
        disabled={!configured}
        onSendText={sendText}
        onStartVoice={() => void startVoice()}
        onFinishVoice={() => void finishVoice()}
        onCancelVoice={() => void recorder.cancel()}
      />
      <KeyboardSpacer bottomInset={insets.bottom} />

    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    container: { flex: 1 },
    flex: { flex: 1, minWidth: 0 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 2,
      paddingBottom: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    title: { fontSize: 16, fontWeight: "700", color: theme.text, letterSpacing: -0.2 },
    subtitle: { fontSize: 12, color: theme.textSecondary, marginTop: 1 },
    livePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      height: 32,
      paddingHorizontal: 10,
      borderRadius: 16,
      backgroundColor: theme.primaryLight,
    },
    livePillText: { fontSize: 12, fontWeight: "700", color: theme.primary },
    iconButton: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.inputBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.75 },
    messages: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 10 },
    bubble: { maxWidth: "84%", paddingHorizontal: 13, paddingVertical: 9 },
    assistantBubble: {
      alignSelf: "flex-start",
      backgroundColor: theme.inputBackground,
      borderRadius: 16,
      borderBottomLeftRadius: 5,
    },
    userBubble: {
      alignSelf: "flex-end",
      backgroundColor: theme.primary,
      borderRadius: 16,
      borderBottomRightRadius: 5,
    },
    bubbleText: { fontSize: 14.5, lineHeight: 20, color: theme.text },
    userText: { fontSize: 14.5, lineHeight: 20, color: "#FFFFFF" },
    voiceLine: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 },
    voiceMeta: { fontSize: 11, color: "rgba(255,255,255,0.85)" },
    assistantBlock: { gap: 8 },
    examples: { gap: 6, marginTop: 2 },
    overline: { fontSize: 11, fontWeight: "700", letterSpacing: 0.6, color: theme.textMuted, marginBottom: 2 },
    example: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 44,
      paddingLeft: 8,
      paddingRight: 12,
      paddingVertical: 6,
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
      backgroundColor: theme.surface,
    },
    examplePressed: { backgroundColor: theme.inputBackground },
    exampleIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    exampleText: { flex: 1, fontSize: 13.5, lineHeight: 18, color: theme.text },
    exampleArrow: { transform: [{ rotate: "45deg" }] },
    notice: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: theme.inputBackground,
    },
    noticeError: { backgroundColor: theme.debtBg },
    noticeText: { flex: 1, fontSize: 13.5, lineHeight: 18, color: theme.text },
    chip: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      height: 32,
      paddingHorizontal: 12,
      borderRadius: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.border,
    },
    chipText: { fontSize: 12.5, fontWeight: "600", color: theme.primary },
    typing: { opacity: 0.85 },
    typingText: { fontSize: 13.5, color: theme.textSecondary, fontStyle: "italic" },
  });
