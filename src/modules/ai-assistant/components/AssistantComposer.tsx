import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "../../../hooks/useTheme";
import { useTranslation } from "../../../i18n";
import type { AppTheme } from "../../../types";
import { hapticTap } from "../../../utils/haptics";
import { VoiceWave } from "./AiVisuals";
import type { RecorderStatus } from "../hooks/useVoiceRecorder";

/** Held at least this long, the button is push-to-talk; a quick tap toggles. */
const HOLD_MS = 350;

interface Props {
  status: RecorderStatus;
  levels: number[];
  seconds: number;
  thinking: boolean;
  disabled: boolean;
  onSendText(text: string): void;
  onStartVoice(): void;
  onFinishVoice(): void;
  onCancelVoice(): void;
}

/**
 * The text field and the microphone. The microphone works both ways: hold it
 * and speak, let go to send; or tap it, speak, tap again to send. It stays the
 * same button throughout, so a press that started listening also ends it.
 */
export function AssistantComposer({
  status,
  levels,
  seconds,
  thinking,
  disabled,
  onSendText,
  onStartVoice,
  onFinishVoice,
  onCancelVoice,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const press = useRef({ at: 0, started: false });
  const listening = status !== "idle";
  const typed = text.trim().length > 0 && !listening;
  const blocked = disabled || thinking;

  const send = () => {
    const value = text.trim();
    if (!value || blocked) return;
    setText("");
    onSendText(value);
  };

  const onPressIn = () => {
    if (blocked || typed) return;
    press.current = { at: Date.now(), started: !listening };
    if (!listening) {
      hapticTap();
      onStartVoice();
    }
  };
  const onPressOut = () => {
    if (blocked) return;
    if (typed) {
      send();
      return;
    }
    const held = Date.now() - press.current.at;
    // Started by this press and held: push-to-talk, sent on release. A quick
    // tap that started it keeps listening; the next press sends.
    if (!press.current.started || held >= HOLD_MS) onFinishVoice();
  };

  return (
    <View style={styles.wrap}>
      {listening ? (
        <View style={styles.listening}>
          <View style={styles.listeningTop}>
            <VoiceWave levels={levels} color={theme.primary} idleColor={theme.border} height={32} barWidth={3} />
            <Text style={styles.timer}>{`0:${String(seconds).padStart(2, "0")}`}</Text>
          </View>
          <Text style={styles.hint}>{t("ai.composer.listeningHint")}</Text>
        </View>
      ) : null}
      <View style={styles.bar}>
        {listening ? (
          <Pressable
            accessibilityRole="button"
            onPress={onCancelVoice}
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={17} color={theme.textSecondary} />
            <Text style={styles.cancelText}>{t("common.cancel")}</Text>
            <View style={styles.flex} />
            <Text style={styles.sideHint}>{t("ai.composer.tapToSend")}</Text>
          </Pressable>
        ) : (
          <View style={styles.inputWrap}>
            {/* A plain input: the chat moves itself above the keyboard (KeyboardSpacer). */}
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={t("ai.composer.placeholder")}
              placeholderTextColor={theme.textMuted}
              style={styles.input}
              editable={!disabled}
              returnKeyType="send"
              // Sent, the keyboard stays: the next question is usually right after.
              submitBehavior="submit"
              onSubmitEditing={send}
              accessibilityLabel={t("ai.composer.placeholder")}
            />
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(typed || listening ? "ai.composer.send" : "ai.composer.holdToTalk")}
          accessibilityState={{ disabled: blocked, busy: thinking }}
          disabled={blocked}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          style={({ pressed }) => [
            styles.mic,
            listening && styles.micListening,
            blocked && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          {thinking || status === "starting" ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name={typed || listening ? "arrow-up" : "mic"} size={21} color="#FFFFFF" />
          )}
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    wrap: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border,
      backgroundColor: theme.surface,
    },
    flex: { flex: 1 },
    bar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    inputWrap: {
      flex: 1,
      height: 42,
      borderRadius: 21,
      backgroundColor: theme.inputBackground,
      justifyContent: "center",
      paddingHorizontal: 14,
    },
    input: { fontSize: 14.5, color: theme.text, padding: 0 },
    // One size in every state: nothing jumps when listening starts.
    mic: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: theme.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    micListening: { borderWidth: 3, borderColor: theme.primaryLight },
    disabled: { opacity: 0.45 },
    pressed: { opacity: 0.85, transform: [{ scale: 0.95 }] },
    listening: { paddingHorizontal: 14, paddingTop: 10, gap: 4 },
    listeningTop: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
    timer: { fontSize: 16, fontWeight: "700", color: theme.text, fontVariant: ["tabular-nums"] },
    hint: { fontSize: 12, color: theme.textSecondary, textAlign: "center" },
    cancel: { flex: 1, height: 42, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 4 },
    cancelText: { fontSize: 13.5, fontWeight: "600", color: theme.textSecondary },
    sideHint: { fontSize: 11.5, color: theme.textMuted, marginRight: 4 },
  });
