import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AudioManager } from "react-native-audio-api";

import * as WakeWord from "../../../../modules/wake-word/src";

/**
 * «Salom Qarz Daftar» opens the live talk. Off by default; turning it on asks
 * for the microphone and downloads the offline Uzbek model once (~50 MB).
 * Recognition runs on the phone, only while the app is open.
 */
const STORAGE_KEY = "ai.wakeWord.enabled";
const MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-uz-0.22.zip";

export type WakePhase = "idle" | "downloading" | "error";

export type WakeState = {
  /** The native module is in this build (Android only). */
  available: boolean;
  enabled: boolean;
  phase: WakePhase;
  percent: number;
  /** Another part of the app is using the microphone right now. */
  micBusy: boolean;
};

let state: WakeState = {
  available: WakeWord.isAvailable,
  enabled: false,
  phase: "idle",
  percent: 0,
  micBusy: false,
};
let micHolds = 0;
const listeners = new Set<() => void>();

function update(patch: Partial<WakeState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

if (WakeWord.isAvailable) {
  void AsyncStorage.getItem(STORAGE_KEY).then((value) => {
    // A setting from before the model was removed (app data cleared) turns off.
    if (value === "1" && WakeWord.isModelReady()) update({ enabled: true });
  });
}

export async function enableWakeWord(): Promise<"ok" | "permission" | "failed"> {
  if (!WakeWord.isAvailable || state.phase === "downloading") return "failed";
  const permission = await AudioManager.requestRecordingPermissions();
  if (permission !== "Granted") return "permission";
  if (!WakeWord.isModelReady()) {
    update({ phase: "downloading", percent: 0 });
    const progress = WakeWord.addProgressListener(({ percent }) => update({ percent }));
    try {
      await WakeWord.downloadModel(MODEL_URL);
    } catch {
      update({ phase: "error" });
      return "failed";
    } finally {
      progress?.remove();
    }
  }
  update({ enabled: true, phase: "idle", percent: 100 });
  await AsyncStorage.setItem(STORAGE_KEY, "1");
  return "ok";
}

export async function disableWakeWord() {
  WakeWord.stop();
  update({ enabled: false, phase: "idle" });
  await AsyncStorage.removeItem(STORAGE_KEY);
}

/**
 * Taken by anything that records. The phrase listener lets go of the
 * microphone right away (not on the next render), so the recorder that
 * starts next gets it.
 */
export function holdMic() {
  micHolds += 1;
  WakeWord.stop();
  if (!state.micBusy) update({ micBusy: true });
}

export function releaseMic() {
  micHolds = Math.max(0, micHolds - 1);
  if (micHolds === 0 && state.micBusy) update({ micBusy: false });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getState = () => state;

export function useWakeWord(): WakeState {
  return useSyncExternalStore(subscribe, getState, getState);
}
