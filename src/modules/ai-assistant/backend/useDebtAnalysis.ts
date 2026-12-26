import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTranslation } from "../../../i18n";
import { getAnalysis, startAnalysis, type AnalysisTarget } from "./aiApi";
import { aiErrorKey, aiLanguage, type AiErrorKey, type AnalysisOverview, type AnalysisText, type DebtMetrics } from "./aiContract";
import { noteAiFailure } from "./useAiAvailability";
import { noteAiQuota } from "./useAiQuota";

/** The server promises 10–90 seconds; past this it is not coming. */
const GIVE_UP_MS = 150_000;
const MAX_POLL_ERRORS = 3;

export interface DebtAnalysis {
  metrics: DebtMetrics | null;
  overview: AnalysisOverview | null;
  text: AnalysisText | null;
  /** What the server is doing now; null once it has answered, or will not. */
  stage: "collecting" | "queued" | "writing" | null;
  /** Why there is no answer. */
  error: AiErrorKey | null;
  retry(): void;
  /** Asks again over a finished analysis, which stays until a new one starts. */
  again(): void;
  asking: boolean;
  /** What asking again came to: nothing new, or why it failed. */
  againNote: "same" | AiErrorKey | null;
}

/** Asks for the analysis and follows it until the assistant has written it. */
export function useDebtAnalysis(target: AnalysisTarget): DebtAnalysis {
  const { user, currentOrganization } = useAuth();
  const { scope, enabled } = getOrganizationQueryScope(user?.id, currentOrganization?.id);
  const { locale } = useTranslation();
  const language = aiLanguage(locale);
  const queryClient = useQueryClient();
  const id = target.kind === "client" ? target.id : 0;

  const start = useQuery({
    queryKey: ["ai-analysis", scope, target.kind, id, language],
    queryFn: async ({ signal }) => {
      try {
        const job = await startAnalysis(target, language, signal);
        if (job.quota) noteAiQuota(queryClient, scope, job.quota);
        return job;
      } catch (error) {
        noteAiFailure(queryClient, scope, error);
        throw error;
      }
    },
    enabled,
    // Asked again on every opening: the server keeps the answer itself and
    // knows when a new debt or payment made it old.
    staleTime: 0,
    retry: false,
    refetchOnReconnect: false,
  });

  const jobId = start.data?.jobId ?? "";
  const running = start.data?.state === "running" && jobId !== "";
  const [expired, setExpired] = useState("");
  useEffect(() => {
    if (!running) return undefined;
    const timer = setTimeout(() => setExpired(jobId), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [jobId, running]);

  const pace = start.data?.pollAfterMs ?? 2_500;
  const poll = useQuery({
    queryKey: ["ai-analysis-job", scope, jobId, language],
    queryFn: async ({ signal }) => {
      const job = await getAnalysis(target, jobId, language, signal);
      // Counted only once the assistant has answered.
      if (job.state !== "running") noteAiQuota(queryClient, scope, job.quota);
      return job;
    },
    enabled: enabled && running && expired !== jobId,
    retry: false,
    staleTime: 0,
    refetchInterval: (query) =>
      (query.state.data && query.state.data.state !== "running") || query.state.errorUpdateCount >= MAX_POLL_ERRORS ? false : pace,
  });

  const [asking, setAsking] = useState(false);
  const [againNote, setAgainNote] = useState<DebtAnalysis["againNote"]>(null);
  const again = async () => {
    if (asking) return;
    setAsking(true);
    setAgainNote(null);
    const { data, error } = await start.refetch();
    setAsking(false);
    setAgainNote(error ? aiErrorKey(error) : data?.cached ? "same" : null);
  };

  const text = start.data?.result ?? poll.data?.result ?? null;
  const gaveUp = running && (expired === jobId || poll.data?.state === "failed" || poll.errorUpdateCount >= MAX_POLL_ERRORS);
  const failed = !text && (start.data?.state === "failed" || gaveUp);
  const stage = start.isFetching && (!start.data || failed)
    ? "collecting"
    : running && !text && !gaveUp
      ? (poll.data ?? start.data)?.queued
        ? "queued"
        : "writing"
      : null;
  return {
    // Only the first answer carries the figures; the ones after it, the words.
    metrics: start.data?.metrics ?? null,
    overview: start.data?.overview ?? null,
    text,
    stage,
    error: stage || text
      ? null
      : start.error
        ? aiErrorKey(start.error)
        : failed
          ? (poll.data?.problem ?? start.data?.problem ?? "ai.errors.busy")
          : null,
    retry: () => {
      setExpired("");
      void queryClient.removeQueries({ queryKey: ["ai-analysis-job", scope, jobId, language] });
      void start.refetch();
    },
    again: () => void again(),
    asking,
    againNote,
  };
}
