import { useEffect, useState } from "react";
import { AppState } from "react-native";

import * as WakeWord from "../../../../modules/wake-word/src";
import { hapticTap } from "../../../utils/haptics";
import { isAssistantConfigured } from "../config";
import { getLiveMode, setLiveMode, type LiveMode } from "../live/liveAssistantStore";
import { useWakeWord } from "./wakeWordStore";

const PHRASES = ["salom qarz daftar", "qarz daftar"];
// Heard alone, these must not count as the phrase.
const DECOYS = ["salom", "qarz", "daftar", "assalomu alaykum"];

/**
 * Listens for «Salom Qarz Daftar» only while it can be acted on: the setting
 * is on, the app is in front, no talk is on and nothing else records.
 * Anything else stops it at once, so it never holds the microphone in the
 * background.
 */
export function useWakeWordListener(liveMode: LiveMode) {
  const { available, enabled, micBusy } = useWakeWord();
  const [foreground, setForeground] = useState(AppState.currentState === "active");

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => setForeground(next === "active"));
    return () => subscription.remove();
  }, []);

  const shouldListen = available && enabled && foreground && !micBusy && liveMode === "off" && isAssistantConfigured();

  useEffect(() => {
    if (!shouldListen) return;
    const wake = WakeWord.addWakeListener(() => {
      if (getLiveMode() !== "off") return;
      // Let go of the microphone before the talk asks for it.
      WakeWord.stop();
      hapticTap();
      setLiveMode("open");
    });
    void WakeWord.start(PHRASES, DECOYS).catch(() => undefined);
    return () => {
      wake?.remove();
      WakeWord.stop();
    };
  }, [shouldListen]);
}
