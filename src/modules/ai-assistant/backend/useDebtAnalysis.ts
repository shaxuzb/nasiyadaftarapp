import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "../../../context/AuthContext";
import { getOrganizationQueryScope } from "../../../core/query/organizationScope";
import { useTranslation } from "../../../i18n";
import { getAnalysis, startAnalysis, type AnalysisTarget } from "./aiApi";
import { aiErrorKey, aiLanguage, type AiErrorKey, type AnalysisText, type DebtMetrics } from "./aiContract";
import { noteAiFailure } from "./useAiAvailability";

/** The server promises 10–90 seconds; past this the numbers stand alone. */
const GIVE_UP_MS = 150_000;
const MAX_POLL_ERRORS = 3;

export interface DebtAnalysis {
  metrics: DebtMetrics | null;
  text: AnalysisText | null;
  /** The numbers are here, the words are being written. */
  writing: boolean;
  /** The words will not come; the numbers still hold. */
  textFailed: boolean;
  error: AiErrorKey | null;
  loading: boolean;
  retry(): void;
}

/** The numbers at once, then the assistant's words when they are ready. */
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
        return await startAnalysis(target, language, signal);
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
    queryFn: ({ signal }) => getAnalysis(target, jobId, language, signal),
    enabled: enabled && running && expired !== jobId,
    retry: false,
    staleTime: 0,
    refetchInterval: (query) =>
      (query.state.data && query.state.data.state !== "running") || query.state.errorUpdateCount >= MAX_POLL_ERRORS ? false : pace,
  });

  const text = start.data?.result ?? poll.data?.result ?? null;
  const gaveUp = running && (expired === jobId || poll.data?.state === "failed" || poll.errorUpdateCount >= MAX_POLL_ERRORS);
  return {
    metrics: start.data?.metrics ?? null,
    text,
    writing: running && !text && !gaveUp,
    textFailed: !text && (start.data?.state === "failed" || gaveUp),
    error: start.data ? null : start.error ? aiErrorKey(start.error) : null,
    loading: start.isFetching && !start.data,
    retry: () => {
      setExpired("");
      void queryClient.removeQueries({ queryKey: ["ai-analysis-job", scope, jobId, language] });
      void start.refetch();
    },
  };
}
