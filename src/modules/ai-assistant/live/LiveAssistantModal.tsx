import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTranslation, type TranslateKey } from "../../../i18n";
import { useTheme } from "../../../hooks/useTheme";
import { hapticError, hapticSuccess, hapticTap } from "../../../utils/haptics";
import { getCurrentNetworkStatus } from "../../../core/network/networkState";
import { AI_COLORS } from "../components/AiVisuals";
import { AssistantCardView } from "../components/AssistantCards";
import { ProposalCard, type ProposalControl, type ProposalOutcome } from "../components/ProposalCard";
import { useAssistantEnvironment } from "../hooks/useAssistantEnvironment";
import type { AssistantReply, AssistantScreen } from "../types";
import { LiveSession, type LiveStatus } from "./liveClient";
import { getLiveMode, setLiveMode } from "./liveAssistantStore";

const STATUS_KEYS: Record<LiveStatus, TranslateKey> = {
  connecting: "ai.live.connecting",
  listening: "ai.live.listening",
  thinking: "ai.live.thinking",
  speaking: "ai.live.speaking",
  error: "ai.live.error",
  closed: "ai.live.closed",
};

/**
 * Talking to the assistant hands-free: it listens, answers aloud, and shows
 * what it did on a card. Dark, like a call, in both themes. Mounted for the
 * whole conversation: hiding it (another screen opened) keeps it talking.
 */
export function LiveAssistantModal({
  visible,
  onMinimize,
  onClose,
  onNavigate,
}: {
  visible: boolean;
  onMinimize(): void;
  onClose(): void;
  onNavigate(screen: AssistantScreen, customerId?: number, params?: Record<string, unknown>): void;
}) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const { t, locale, setLocale } = useTranslation();
  const env = useAssistantEnvironment();
  const session = useRef<LiveSession | null>(null);
  const [status, setStatus] = useState<LiveStatus>("connecting");
  const [failure, setFailure] = useState<TranslateKey | null>(null);
  const [userText, setUserText] = useState("");
  const [modelText, setModelText] = useState("");
  const [action, setAction] = useState<{ reply: AssistantReply; outcome?: ProposalOutcome } | null>(null);
  const [muted, setMuted] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const level = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  // A new user turn starts fresh captions.
  const turnDone = useRef(true);
  // The card on screen, so a spoken "save it" presses its button.
  const proposal = useRef<ProposalControl | null>(null);

  const handlers = useRef({ onNavigate, setLocale, locale });
  handlers.current = { onNavigate, setLocale, locale };

  const handleAction = useCallback((reply: AssistantReply) => {
    hapticSuccess();
    switch (reply.kind) {
      case "navigate":
        handlers.current.onNavigate(reply.screen, reply.customerId);
        return;
      case "sms":
        handlers.current.onNavigate("sms", undefined, { preselectedIds: [reply.customer.id] });
        return;
      case "language":
        if (reply.locale !== handlers.current.locale) handlers.current.setLocale(reply.locale);
        setAction({ reply });
        return;
      default:
        setAction({ reply });
        // A card to check: bring the conversation back into view.
        if (getLiveMode() === "minimized") setLiveMode("open");
    }
  }, []);

  useEffect(() => {
    if (getCurrentNetworkStatus() === "offline") {
      setStatus("error");
      setFailure("ai.errors.offline");
      return;
    }
    const live = new LiveSession(env.data, env.context, {
      onStatus: setStatus,
      onUserText: (text) => {
        if (turnDone.current) {
          turnDone.current = false;
          setUserText(text);
          setModelText("");
        } else {
          setUserText((current) => current + text);
        }
      },
      onModelText: (text) => setModelText((current) => current + text),
      onTurnComplete: () => {
        turnDone.current = true;
      },
      onAction: handleAction,
      onConfirm: async (decision) => {
        const card = proposal.current;
        if (!card) return "There is no card on screen to save.";
        if (getLiveMode() === "minimized") setLiveMode("open");
        return decision === "cancel" ? card.cancel() : card.save();
      },
      onLevel: (value) => level.setValue(value),
    });
    session.current = live;
    live
      .start()
      .then((result) => {
        if (result === "permission") setFailure("ai.errors.micPermission");
        else if (result === "failed") setFailure("ai.live.error");
      })
      .catch(() => {
        hapticError();
        setStatus("error");
        setFailure("ai.errors.micFailed");
      });
    return () => {
      void live.close();
      session.current = null;
    };
    // One conversation per mount: the shop's data is read through `env.data`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!visible) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, visible]);

  const end = () => {
    hapticTap();
    void session.current?.close();
    onClose();
  };

  const minimize = () => {
    hapticTap();
    setTyping(false);
    onMinimize();
  };

  const toggleMute = () => {
    hapticTap();
    setMuted((current) => {
      session.current?.setMuted(!current);
      return !current;
    });
  };

  const sendDraft = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    setTyping(false);
    turnDone.current = false;
    setUserText(text);
    setModelText("");
    session.current?.sendText(text);
  };

  const scale = Animated.add(
    pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] }),
    level.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35], extrapolate: "clamp" }),
  );
  const speaking = status === "speaking";
  const label = failure ? t(failure) : muted && status === "listening" ? t("ai.live.muted") : t(STATUS_KEYS[status]);
  const cardActions = useMemo(
    () => ({
      readOnly: env.context.readOnly,
      onOpenCustomer: (id: number) => onNavigate("customer", id),
      onWrite: () => undefined,
      onShowAll: (kind: "due_today" | "overdue" | "top_debtors" | "today") =>
        onNavigate(kind === "due_today" ? "due_today" : "customers"),
    }),
    [env.context.readOnly, onNavigate],
  );

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={minimize}>
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.top}>
          <View style={styles.liveTag}>
            <View style={[styles.dot, failure ? styles.dotOff : null]} />
            <Text style={styles.liveText}>{t("ai.live.title")}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("ai.live.minimize")} onPress={minimize} style={styles.topButton}>
            <Ionicons name="chevron-down" size={24} color="#FFFFFF" />
          </Pressable>
        </View>

        <ScrollView style={styles.flex} contentContainerStyle={styles.middle} keyboardShouldPersistTaps="handled">
          <Animated.View style={[styles.orbOuter, { transform: [{ scale }] }]}>
            <View style={[styles.orb, speaking && styles.orbSpeaking]}>
              <Ionicons name={speaking ? "volume-high" : "sparkles"} size={44} color={AI_COLORS.cyan} />
            </View>
          </Animated.View>
          <Text style={styles.status} accessibilityLiveRegion="polite">
            {label}
          </Text>

          {userText ? <Text style={styles.userCaption}>“{userText.trim()}”</Text> : null}
          {modelText ? <Text style={styles.modelCaption}>{modelText.trim()}</Text> : null}
          {!userText && !modelText && !failure ? <Text style={styles.hint}>{t("ai.live.hint")}</Text> : null}

          {action ? (
            <View style={styles.card}>
              {action.reply.kind === "proposal" ? (
                <ProposalCard
                  ref={proposal}
                  proposal={action.reply.proposal}
                  outcome={action.outcome}
                  onOutcome={(outcome, customer, byVoice) => {
                    setAction((current) => (current ? { ...current, outcome } : current));
                    // Asked by voice: the answer goes back with the tool call.
                    if (byVoice) return;
                    session.current?.sendNote(
                      outcome === "cancelled"
                        ? "(I cancelled that on screen.)"
                        : `(I pressed Save: it is ${outcome === "queued" ? "queued on the phone" : "saved"}${customer ? ` for ${customer.fullName}` : ""}.)`,
                    );
                  }}
                  onEdit={() => undefined}
                />
              ) : action.reply.kind === "answer" && action.reply.card ? (
                <AssistantCardView card={action.reply.card} actions={cardActions} />
              ) : action.reply.kind === "language" ? (
                <View style={styles.langCard}>
                  <Ionicons name="language" size={20} color={theme.primary} />
                  <Text style={styles.langText}>{action.reply.text}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        {typing ? (
          <View style={styles.typeRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              autoFocus
              placeholder={t("ai.composer.placeholder")}
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.typeInput}
              returnKeyType="send"
              onSubmitEditing={sendDraft}
            />
            <Pressable accessibilityRole="button" accessibilityLabel={t("ai.composer.send")} onPress={sendDraft} style={styles.sendButton}>
              <Ionicons name="arrow-up" size={22} color={AI_COLORS.navy} />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.controls}>
          <Control
            icon={muted ? "mic-off" : "mic"}
            label={t(muted ? "ai.live.unmute" : "ai.live.mute")}
            active={muted}
            disabled={!!failure}
            onPress={toggleMute}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("ai.live.end")}
            onPress={end}
            style={({ pressed }) => [styles.endButton, pressed && styles.pressed]}
          >
            <Ionicons name="call" size={28} color="#FFFFFF" style={styles.endIcon} />
          </Pressable>
          <Control
            icon="keypad"
            label={t("ai.live.type")}
            active={typing}
            disabled={!!failure}
            onPress={() => setTyping((current) => !current)}
          />
        </View>
      </View>
    </Modal>
  );
}

function Control({
  icon,
  label,
  active,
  disabled,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  active: boolean;
  disabled: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.control, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <View style={[styles.controlCircle, active && styles.controlActive]}>
        <Ionicons name={icon} size={24} color={active ? AI_COLORS.navy : "#FFFFFF"} />
      </View>
      <Text style={styles.controlLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: AI_COLORS.navy, paddingHorizontal: 20 },
  flex: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 },
  liveTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#22C55E" },
  dotOff: { backgroundColor: "#94A3B8" },
  liveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
  topButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  middle: { alignItems: "center", paddingTop: 36, paddingBottom: 16, gap: 14 },
  orbOuter: {
    width: 176,
    height: 176,
    borderRadius: 88,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(34, 211, 238, 0.10)",
  },
  orb: {
    width: 128,
    height: 128,
    borderRadius: 64,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(34, 211, 238, 0.16)",
    borderWidth: 1.5,
    borderColor: "rgba(34, 211, 238, 0.55)",
  },
  orbSpeaking: { backgroundColor: "rgba(34, 211, 238, 0.28)" },
  status: { color: AI_COLORS.cyan, fontSize: 15, fontWeight: "700", marginTop: 6 },
  hint: { color: "rgba(255,255,255,0.6)", fontSize: 14, textAlign: "center", lineHeight: 20, paddingHorizontal: 12 },
  userCaption: { color: "rgba(255,255,255,0.7)", fontSize: 15, textAlign: "center", lineHeight: 21, fontStyle: "italic" },
  modelCaption: { color: "#FFFFFF", fontSize: 19, fontWeight: "600", textAlign: "center", lineHeight: 26 },
  card: { alignSelf: "stretch", marginTop: 8 },
  langCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  langText: { flex: 1, fontSize: 15, color: "#0F172A" },
  typeRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 },
  typeInput: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 16,
    color: "#FFFFFF",
    fontSize: 15,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: AI_COLORS.cyan,
    alignItems: "center",
    justifyContent: "center",
  },
  controls: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-around" },
  control: { width: 84, alignItems: "center", gap: 6 },
  controlCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  controlActive: { backgroundColor: "#FFFFFF" },
  controlLabel: { color: "rgba(255,255,255,0.75)", fontSize: 12 },
  endButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EF4444",
  },
  endIcon: { transform: [{ rotate: "135deg" }] },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
