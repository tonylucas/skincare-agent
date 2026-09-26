import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

import { api } from "@/api/client";
import { ApiError, unwrap } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";

import { fetchLatestJob } from "./analysisJob";

export type AnalysisKind = "symptoms" | "review";

const START_KEY = ["analysis", "start"] as const;

/** The waiting screen of a job. */
export const jobHref = (job: AnalysisJob) =>
  ({ pathname: "/analysis", params: { job: job.id } }) as const;

/**
 * POST /analyses: answers 202 with the job at once, the run goes on server-side. A 409
 * (one already running) resolves to that running job, so the caller just opens it.
 */
export function useStartAnalysis() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: START_KEY,
    mutationFn: async (kind: AnalysisKind): Promise<AnalysisJob> => {
      try {
        return await unwrap(api.POST("/analyses", { body: { kind } }));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        const running = await fetchLatestJob(queryClient);
        if (running?.status === "running") return running;
        throw error;
      }
    },
    // Seeds the poll, so the waiting screen shows the job without a first read.
    onSuccess: (job) => queryClient.setQueryData(queryKeys.latestJob, job),
    // A quota was maybe spent: the Compte page rereads it.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.quotas }),
  });
}

/** The last refused start (quota, pause, offline…), for /analysis without a job; null after a reload. */
export function useStartError(): { kind: AnalysisKind; error: Error } | null {
  const failed = useMutationState({
    filters: { mutationKey: START_KEY, status: "error" },
    select: (m) => ({ kind: m.state.variables as AnalysisKind, error: m.state.error as Error }),
  });
  return failed.at(-1) ?? null;
}

/**
 * Starts a run and opens it: the job's waiting screen, or /analysis showing the refusal.
 * `open` is router.push from Ma peau, router.replace from a retry.
 */
export function useLaunchAnalysis(open: typeof router.push = router.push) {
  const mutation = useStartAnalysis();
  const launch = (kind: AnalysisKind) => {
    // In-flight guard against a double tap; the database refuses a second running job anyway.
    if (mutation.isPending) return;
    mutation.mutate(kind, {
      onSuccess: (job) => open(jobHref(job)),
      onError: () => open("/analysis"),
    });
  };
  return { launch, starting: mutation.isPending };
}
