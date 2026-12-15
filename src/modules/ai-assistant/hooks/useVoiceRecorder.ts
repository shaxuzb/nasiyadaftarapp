import { useCallback, useEffect, useRef, useState } from "react";
import { AudioManager, AudioRecorder } from "react-native-audio-api";

import { GEMINI_CONFIG } from "../config";
import { holdMic, releaseMic } from "../wake/wakeWordStore";
import { INPUT_SAMPLE_RATE, concatFloat, encodeWav, levelOf, resample } from "../utils/pcm";

export type RecorderStatus = "idle" | "starting" | "recording";

export type RecordingResult =
  | { ok: true; wav: Uint8Array; seconds: number }
  | { ok: false; reason: "permission" | "too_short" | "failed" | "cancelled" };

/** How many recent loudness values the waveform draws. */
export const LEVEL_HISTORY = 28;
/** Less than this is a tap on the button, not something said. */
const MIN_SECONDS = 0.6;

let sharedRecorder: AudioRecorder | null = null;
function recorder(): AudioRecorder {
  sharedRecorder ??= new AudioRecorder({ androidInputPreset: "voiceRecognition" });
  return sharedRecorder;
}

/**
 * Records one spoken request: press, speak, release. Kept in memory as
 * 16 kHz samples (a 30 second request is about 1 MB) and handed back as a
 * WAV, which is what Gemini reads.
 */
export function useVoiceRecorder({ onAutoStop }: { onAutoStop?: (result: RecordingResult) => void } = {}) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [levels, setLevels] = useState<number[]>(() => new Array(LEVEL_HISTORY).fill(0));
  const [seconds, setSeconds] = useState(0);
  const chunks = useRef<Float32Array[]>([]);
  const sampleRate = useRef(INPUT_SAMPLE_RATE);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const active = useRef(false);
  const holding = useRef(false);
  const autoStopRef = useRef(onAutoStop);
  autoStopRef.current = onAutoStop;

  const clearTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };

  const release = useCallback(async () => {
    clearTimer();
    const instance = recorder();
    instance.clearOnAudioReady();
    if (instance.isRecording()) await instance.stop().catch(() => undefined);
    await AudioManager.setAudioSessionActivity(false).catch(() => undefined);
    active.current = false;
    if (holding.current) {
      holding.current = false;
      releaseMic();
    }
    setStatus("idle");
    setSeconds(0);
    setLevels(new Array(LEVEL_HISTORY).fill(0));
  }, []);

  const finish = useCallback(async (): Promise<RecordingResult> => {
    if (!active.current) return { ok: false, reason: "cancelled" };
    const elapsed = (Date.now() - startedAt.current) / 1000;
    await release();
    const samples = resample(concatFloat(chunks.current), sampleRate.current, INPUT_SAMPLE_RATE);
    chunks.current = [];
    if (elapsed < MIN_SECONDS || samples.length < INPUT_SAMPLE_RATE * MIN_SECONDS * 0.8) {
      return { ok: false, reason: "too_short" };
    }
    return { ok: true, wav: encodeWav(samples, INPUT_SAMPLE_RATE), seconds: elapsed };
  }, [release]);

  const start = useCallback(async (): Promise<"recording" | "permission" | "failed"> => {
    if (active.current) return "recording";
    active.current = true;
    holding.current = true;
    holdMic();
    setStatus("starting");
    try {
      const permission = await AudioManager.requestRecordingPermissions();
      if (permission !== "Granted") {
        active.current = false;
        holding.current = false;
        releaseMic();
        setStatus("idle");
        return "permission";
      }
      AudioManager.setSystemOptions({
        ios: { category: "playAndRecord", mode: "spokenAudio", options: ["defaultToSpeaker", "allowBluetoothHFP"] },
      });
      await AudioManager.setAudioSessionActivity(true);
      chunks.current = [];
      const instance = recorder();
      const ready = instance.onAudioReady(
        { sampleRate: INPUT_SAMPLE_RATE, bufferLength: INPUT_SAMPLE_RATE / 10, channelCount: 1 },
        ({ buffer }) => {
          sampleRate.current = buffer.sampleRate;
          const data = new Float32Array(buffer.getChannelData(0));
          chunks.current.push(data);
          const level = levelOf(data);
          setLevels((current) => [...current.slice(1), level]);
        },
      );
      if (ready.status === "error") throw new Error(ready.message);
      const started = await instance.start();
      if (started.status === "error") throw new Error(started.message);
      startedAt.current = Date.now();
      setStatus("recording");
      timer.current = setInterval(() => {
        const elapsed = (Date.now() - startedAt.current) / 1000;
        setSeconds(Math.floor(elapsed));
        // A request, not a speech: past the limit it is sent as it is.
        if (elapsed >= GEMINI_CONFIG.maxRecordingSeconds) {
          void finish().then((result) => autoStopRef.current?.(result));
        }
      }, 250);
      return "recording";
    } catch (error) {
      if (__DEV__) console.warn("Voice recorder failed to start", error);
      await release();
      return "failed";
    }
  }, [finish, release]);

  const cancel = useCallback(async () => {
    chunks.current = [];
    if (active.current) await release();
  }, [release]);

  // Leaving the screen mid-recording lets go of the microphone.
  useEffect(() => () => void cancel(), [cancel]);

  return { status, levels, seconds, start, finish, cancel };
}
