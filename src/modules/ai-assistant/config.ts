// The assistant talks to Gemini straight from the phone. That is a DEMO
// setup: an EXPO_PUBLIC_ key is built into the app and can be read out of it.
// Before a store release these calls move behind the backend, which keeps the
// key and hands the Live API a short-lived token instead.

const key = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim() ?? "";

function list(value: string | undefined, fallback: string[]): string[] {
  const items = (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : fallback;
}

export const GEMINI_CONFIG = {
  apiKey: key,
  baseUrl: "https://generativelanguage.googleapis.com/v1beta",
  liveUrl:
    "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent",
  /**
   * Tried in order: a model that is busy (503) or over its quota (429) hands
   * the request to the next one, so a demand spike does not stop the app.
   */
  // A free key allows about 20 requests a day per model: the longer the
  // list, the longer the day lasts. Best first; the lighter ones last.
  models: list(process.env.EXPO_PUBLIC_GEMINI_MODELS, [
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemini-3.7-flash",
    "gemini-3.6-flash",
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-flash-lite-latest",
  ]),
  liveModels: list(process.env.EXPO_PUBLIC_GEMINI_LIVE_MODELS, [
    "gemini-4-live",
    "gemini-3.8-live",
  ]),
  /** A spoken request longer than this is cut off: a command, not a speech. */
  // Just under the minute the backend takes.
  maxRecordingSeconds: 59,
  requestTimeoutMs: 30_000,
} as const;

export function isAssistantConfigured(): boolean {
  return GEMINI_CONFIG.apiKey.length > 0;
}
