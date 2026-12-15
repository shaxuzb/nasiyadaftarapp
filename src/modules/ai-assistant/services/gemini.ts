import { GEMINI_CONFIG } from "../config";

// The few shapes of Gemini's REST API the assistant uses.

export type GeminiPart =
  | { text: string; thoughtSignature?: string }
  | { inlineData: { mimeType: string; data: string } }
  | {
      functionCall: { id?: string; name: string; args?: Record<string, unknown> };
      thoughtSignature?: string;
    }
  | {
      functionResponse: { id?: string; name: string; response: Record<string, unknown> };
    };

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

export interface GeminiSchema {
  type: "OBJECT" | "STRING" | "NUMBER" | "INTEGER" | "BOOLEAN" | "ARRAY";
  description?: string;
  enum?: string[];
  properties?: Record<string, GeminiSchema>;
  required?: string[];
  items?: GeminiSchema;
  nullable?: boolean;
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters?: GeminiSchema;
}

export interface GenerateRequest {
  systemInstruction?: string;
  contents: GeminiContent[];
  tools?: GeminiFunctionDeclaration[];
  /** Every answer must be a function call: the assistant never just chats. */
  forceTools?: boolean;
  responseSchema?: GeminiSchema;
  signal?: AbortSignal;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly kind: "busy" | "quota" | "network" | "blocked" | "config" | "unknown",
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

function errorKind(status: number): GeminiError["kind"] {
  if (status === 503 || status === 500 || status === 504) return "busy";
  if (status === 429) return "quota";
  if (status === 400 || status === 403 || status === 404) return "config";
  return "unknown";
}

/**
 * Models whose quota is spent, until when. A spent model answers 429 at once
 * for hours; asking it again every time only makes each answer slower.
 */
const spentUntil = new Map<string, number>();

/** "80984s" in the error's RetryInfo, or an hour when it does not say. */
function retryDelayMs(json: Record<string, any>): number {
  const details = (json?.error?.details ?? []) as { retryDelay?: string }[];
  const delay = details.find((detail) => typeof detail.retryDelay === "string")?.retryDelay;
  const seconds = delay ? Number.parseFloat(delay) : NaN;
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60 * 60 * 1000;
}

async function callModel(model: string, body: unknown, signal?: AbortSignal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEMINI_CONFIG.requestTimeoutMs);
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort);
  try {
    const response = await fetch(`${GEMINI_CONFIG.baseUrl}/models/${model}:generateContent`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": GEMINI_CONFIG.apiKey,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const json = (await response.json().catch(() => ({}))) as Record<string, any>;
    if (!response.ok) {
      if (response.status === 429) spentUntil.set(model, Date.now() + retryDelayMs(json));
      // Not offered to this key: no use asking again today.
      if (response.status === 404) spentUntil.set(model, Date.now() + 24 * 60 * 60 * 1000);
      throw new GeminiError(json?.error?.message ?? `HTTP ${response.status}`, errorKind(response.status));
    }
    return json;
  } catch (error) {
    if (error instanceof GeminiError) throw error;
    if (signal?.aborted) throw error;
    throw new GeminiError(error instanceof Error ? error.message : "network", "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}

/**
 * One turn of the model. Returns the parts it answered with, exactly as sent
 * (thought signatures included): they go back into the history unchanged, or
 * the next turn is refused.
 */
export async function generate(request: GenerateRequest): Promise<GeminiPart[]> {
  if (!GEMINI_CONFIG.apiKey) throw new GeminiError("EXPO_PUBLIC_GEMINI_API_KEY is not set", "config");
  const body: Record<string, unknown> = { contents: request.contents };
  if (request.systemInstruction) {
    body.systemInstruction = { parts: [{ text: request.systemInstruction }] };
  }
  if (request.tools?.length) {
    body.tools = [{ functionDeclarations: request.tools }];
    if (request.forceTools) body.toolConfig = { functionCallingConfig: { mode: "ANY" } };
  }
  if (request.responseSchema) {
    body.generationConfig = {
      responseMimeType: "application/json",
      responseSchema: request.responseSchema,
    };
  }

  let lastError: unknown = null;
  // A demand spike passes in seconds: when a model was only busy, one more
  // round after a short wait answers most requests.
  for (let round = 0; round < 2; round++) {
    let busy = false;
    for (const model of GEMINI_CONFIG.models) {
      if ((spentUntil.get(model) ?? 0) > Date.now()) {
        lastError ??= new GeminiError("Quota spent", "quota");
        continue;
      }
      try {
        const json = await callModel(model, body, request.signal);
        const candidate = json?.candidates?.[0];
        const parts = candidate?.content?.parts as GeminiPart[] | undefined;
        if (!parts?.length) {
          const reason = candidate?.finishReason ?? json?.promptFeedback?.blockReason ?? "empty";
          throw new GeminiError(`No answer: ${reason}`, "blocked");
        }
        return parts;
      } catch (error) {
        lastError = error;
        if (request.signal?.aborted) throw error;
        // Busy, over quota, or unknown to this key: the next model may answer.
        const kind = error instanceof GeminiError ? error.kind : "unknown";
        if (kind !== "busy" && kind !== "quota" && kind !== "config" && kind !== "network") throw error;
        // Only "busy" passes in seconds; a spent quota lasts until tomorrow.
        if (kind === "busy") busy = true;
      }
    }
    if (!busy || round > 0) break;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    if (request.signal?.aborted) throw lastError;
  }
  throw lastError ?? new GeminiError("No model answered", "unknown");
}

export function textOf(parts: GeminiPart[]): string {
  return parts
    .map((part) => ("text" in part ? part.text : ""))
    .join("")
    .trim();
}

/** A JSON answer (`responseSchema`), read leniently. */
export function jsonOf<T>(parts: GeminiPart[]): T | null {
  const text = textOf(parts).replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
