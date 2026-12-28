import { File, Paths } from "expo-file-system";

import { apiClient } from "../../../services/axiosService";
import { todayDateOnly } from "../../../utils/dateOnly";
import { readAnalysisJob, readOverduePage, readQuota, readVoiceProposal, type AiQuota, type AnalysisJob, type OverdueFilter, type OverduePage, type VoiceProposal } from "./aiContract";

export type AnalysisTarget = { kind: "client"; id: number } | { kind: "shop" };

/** Upload plus the server's own minute for speech. */
const VOICE_TIMEOUT_MS = 75_000;

const analysisPath = (target: AnalysisTarget) =>
  target.kind === "client" ? `/clients/${target.id}/ai-analysis` : "/reports/ai-analysis";

/**
 * Speech to a form suggestion. Nothing is saved by it. `onSent` is called once
 * the recording has left the phone and the server is working on it.
 */
export async function parseVoice(
  wav: Uint8Array,
  language: string,
  signal?: AbortSignal,
  onSent?: () => void,
): Promise<VoiceProposal> {
  const today = todayDateOnly();
  // React Native uploads a file by its address, so the recording is put in the
  // cache for the length of the request and removed straight after.
  const file = new File(Paths.cache, `voice-${Date.now()}.wav`);
  try {
    file.create({ overwrite: true });
    file.write(wav);
    const form = new FormData();
    form.append("audio", { uri: file.uri, name: "voice.wav", type: "audio/wav" } as unknown as Blob);
    form.append("language", language);
    form.append("referenceDate", today);
    const { data } = await apiClient.post<unknown>("/debt/voice-parse", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: VOICE_TIMEOUT_MS,
      signal,
      onUploadProgress: ({ loaded, total }) => {
        if (total && loaded >= total) onSent?.();
      },
    });
    return readVoiceProposal(data, today);
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // The system empties the cache by itself.
    }
  }
}

export async function startAnalysis(target: AnalysisTarget, language: string, signal?: AbortSignal): Promise<AnalysisJob> {
  const { data } = await apiClient.post<unknown>(analysisPath(target), { language }, { timeout: 30_000, signal });
  return readAnalysisJob(data);
}

export async function getAnalysis(target: AnalysisTarget, jobId: string, language: string, signal?: AbortSignal): Promise<AnalysisJob> {
  const { data } = await apiClient.get<unknown>(`${analysisPath(target)}/${encodeURIComponent(jobId)}`, {
    params: { language },
    signal,
  });
  return readAnalysisJob(data);
}

/** Customers who are late, in the server's order. Not an AI action: it uses up nothing. */
export async function getOverdueClients(filter: OverdueFilter, page: number, language: string, signal?: AbortSignal): Promise<OverduePage> {
  const { data } = await apiClient.get<unknown>("/reports/overdue-clients", {
    params: { filter, page, pageSize: 50, language },
    signal,
  });
  return readOverduePage(data);
}

/** AI actions left on the plan; null where the server does not count them. */
export async function getAiQuota(signal?: AbortSignal): Promise<AiQuota | null> {
  try {
    const { data } = await apiClient.get<unknown>("/ai/quota", { timeout: 6_000, signal });
    return readQuota(data);
  } catch (error) {
    // An older server: remembered as "not counted" rather than asked again and again.
    if ((error as { response?: { status?: number } }).response?.status === 404) return null;
    throw error;
  }
}

/**
 * Sends empty text: the assistant refuses it as "text_required", a server where
 * it is off answers "ai_not_configured". Nothing is parsed or started. (The
 * backend asks not to poll a made-up analysis job for this.)
 */
export async function probeAssistant(signal?: AbortSignal): Promise<void> {
  await apiClient.post("/debt/text-parse", { text: "", language: "uz" }, { signal });
}
