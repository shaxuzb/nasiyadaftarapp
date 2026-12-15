import { File, Paths } from "expo-file-system";

import { apiClient } from "../../../services/axiosService";
import { todayDateOnly } from "../../../utils/dateOnly";
import { readAnalysisJob, readVoiceProposal, type AnalysisJob, type VoiceProposal } from "./aiContract";

export type AnalysisTarget = { kind: "client"; id: number } | { kind: "shop" };

const NO_JOB = "00000000-0000-0000-0000-000000000000";
/** Upload plus the server's own minute for speech. */
const VOICE_TIMEOUT_MS = 75_000;

const analysisPath = (target: AnalysisTarget) =>
  target.kind === "client" ? `/clients/${target.id}/ai-analysis` : "/reports/ai-analysis";

/** Speech to a form suggestion. Nothing is saved by it. */
export async function parseVoice(wav: Uint8Array, language: string, signal?: AbortSignal): Promise<VoiceProposal> {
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

/**
 * Asks for a job that does not exist: the assistant answers "no such job", a
 * server without it says so. Starts nothing and uses none of the daily limit.
 */
export async function probeAssistant(by: "reports" | "clients" | "voice", signal?: AbortSignal): Promise<void> {
  if (by === "voice") await apiClient.post("/debt/text-parse", { text: "", language: "uz" }, { signal });
  else await apiClient.get(`${by === "reports" ? "/reports" : "/clients/0"}/ai-analysis/${NO_JOB}`, { params: { language: "uz" }, signal });
}
