import { todayDateOnly } from "../../../utils/dateOnly";
import { GeminiError } from "../services/gemini";
import { parseSpokenTransaction } from "../services/transactionSpeech";
import { bytesToBase64 } from "../utils/base64";
import { parseVoice } from "./aiApi";
import { aiErrorKey, aiLanguage, type AiErrorKey, type VoiceProposal } from "./aiContract";

/**
 * Speech for the open customer's form. The backend does it where it can; on a
 * server without the assistant the demo key does, as before.
 */
export async function understandSpeech(input: {
  backend: boolean;
  wav: Uint8Array;
  locale: string;
  currencyLabel: string;
  customerName: string;
  signal: AbortSignal;
}): Promise<VoiceProposal> {
  if (input.backend) return parseVoice(input.wav, aiLanguage(input.locale), input.signal);
  const spoken = await parseSpokenTransaction({
    audioWavBase64: bytesToBase64(input.wav),
    today: todayDateOnly(),
    currencyLabel: input.currencyLabel,
    customerName: input.customerName,
    signal: input.signal,
  });
  return { ...spoken, client: { status: "noName" }, warnings: [] };
}

export function speechErrorKey(error: unknown): AiErrorKey {
  if (error instanceof GeminiError) {
    if (error.kind === "quota") return "ai.errors.quota";
    if (error.kind === "busy") return "ai.errors.busy";
    return error.kind === "network" ? "ai.errors.network" : "ai.errors.failed";
  }
  return aiErrorKey(error);
}
