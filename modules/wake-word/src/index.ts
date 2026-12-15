import { requireOptionalNativeModule } from "expo";
import type { EventSubscription } from "expo-modules-core";

type WakeWordEvents = {
  onWake: () => void;
  onProgress: (event: { percent: number }) => void;
  onError: (event: { code: string; message: string }) => void;
};

interface WakeWordNativeModule {
  isModelReady: () => boolean;
  downloadModel: (url: string) => Promise<void>;
  start: (phrases: string[], decoys: string[]) => Promise<void>;
  stop: () => void;
  addListener: <EventName extends keyof WakeWordEvents>(
    eventName: EventName,
    listener: WakeWordEvents[EventName],
  ) => EventSubscription;
}

const nativeModule = requireOptionalNativeModule<WakeWordNativeModule>("WakeWord");

/** False on iOS and in builds made before the module was added. */
export const isAvailable = nativeModule !== null;

export function isModelReady(): boolean {
  return nativeModule?.isModelReady() ?? false;
}

export async function downloadModel(url: string): Promise<void> {
  if (!nativeModule) throw new Error("unavailable");
  await nativeModule.downloadModel(url);
}

/**
 * Any of `phrases` wakes (a partial result only matches the first one).
 * `decoys` are words heard alone that must not be forced into a phrase.
 */
export async function start(phrases: string[], decoys: string[] = []): Promise<void> {
  if (!nativeModule) throw new Error("unavailable");
  await nativeModule.start(phrases, decoys);
}

export function stop(): void {
  nativeModule?.stop();
}

export function addWakeListener(listener: () => void): EventSubscription | null {
  return nativeModule?.addListener("onWake", listener) ?? null;
}

export function addProgressListener(listener: (event: { percent: number }) => void): EventSubscription | null {
  return nativeModule?.addListener("onProgress", listener) ?? null;
}
