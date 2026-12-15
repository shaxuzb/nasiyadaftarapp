import { useSyncExternalStore } from "react";

/**
 * The live conversation outlives the screen it was started on:
 * "open" shows it full screen, "minimized" keeps it talking behind the app
 * (the AI button pulses), "off" ends it.
 */
export type LiveMode = "off" | "open" | "minimized";

let mode: LiveMode = "off";
const listeners = new Set<() => void>();

export function setLiveMode(next: LiveMode) {
  if (mode === next) return;
  mode = next;
  listeners.forEach((listener) => listener());
}

export function getLiveMode() {
  return mode;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLiveMode(): LiveMode {
  return useSyncExternalStore(subscribe, getLiveMode, getLiveMode);
}
