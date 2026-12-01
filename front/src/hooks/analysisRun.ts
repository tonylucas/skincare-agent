import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";

import { api } from "@/api/client";
import { ApiError, unwrap } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import i18n from "@/i18n";
import { queryKeys } from "@/lib/queryKeys";
import { useSession } from "@/lib/session";

import { fetchLatestJob } from "./analysisJob";
import { analysesQuery } from "./useAnalyses";

export type AnalysisKind = AnalysisJob["kind"];

const START_KEY = ["analysis", "start"] as const;

/** What to analyse: a review may name the version it evaluates (a trial), else the routine. */
type StartVariables = { kind: AnalysisKind; version?: number };

/** The waiting screen of a job. */
export const jobHref = (job: AnalysisJob) =>
  ({ pathname: "/analysis", params: { job: job.id } }) as const;

/**
 * POST /analyses: answers 202 with the job at once, the run goes on server-side. `after`
 * is the newest analysis this tab shows, so a tab left behind is refused rather than
 * redoing one made elsewhere. A 409 (one already running, or a newer one) resolves to
 * the latest job, so the caller just opens it; it may have finished meanwhile, and its
 * screen then shows the result.
 */
export function useStartAnalysis() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: START_KEY,
    mutationFn: async ({ kind, version }: StartVariables): Promise<AnalysisJob> => {
      try {
        // The cached list as shown; read once if this tab never loaded it.
        const after = (await queryClient.ensureQueryData(analysesQuery))[0]?.id ?? null;
        return await unwrap(api.POST("/analyses", { body: { kind, routine_version: version, after } }));
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        if (error.code === "stale_analysis") void queryClient.invalidateQueries({ queryKey: queryKeys.analyses });
        const latest = await fetchLatestJob(queryClient);
        if (latest?.status === "running" || latest?.status === "done") return latest;
        throw error;
      }
    },
    // Seeds the poll, so the waiting screen shows the job without a first read.
    onSuccess: (job) => queryClient.setQueryData(queryKeys.latestJob, job),
    // A quota was maybe spent: the Compte page rereads it.
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.quotas }),
  });
}

/** The waiting and error screens' caption: what is analysed, on which routine version. */
export function runMeta(kind: AnalysisKind, version: number | undefined): string {
  if (kind === "review") return version ? i18n.t("analysis.meta.reviewVersion", { version }) : i18n.t("analysis.meta.review");
  return version ? i18n.t("analysis.meta.symptomsVersion", { version }) : i18n.t("analysis.meta.symptoms");
}

/** The last refused start (quota, pause, offline…), for /analysis without a job; null after a reload. */
export function useStartError(): (StartVariables & { error: Error }) | null {
  const failed = useMutationState({
    filters: { mutationKey: START_KEY, status: "error" },
    select: (m) => ({ ...(m.state.variables as StartVariables), error: m.state.error as Error }),
  });
  return failed.at(-1) ?? null;
}

/**
 * Starts a run and opens it: the job's waiting screen, or /analysis showing the refusal.
 * `open` is router.push from Ma peau, router.replace from a retry.
 */
export function useLaunchAnalysis(open: typeof router.push = router.push) {
  const mutation = useStartAnalysis();
  const { session } = useSession();
  const launch = (kind: AnalysisKind, version?: number) => {
    // Without an account the API refuses it: invite to sign up instead, the data stays.
    if (session?.user.is_anonymous) return router.push("/join");
    // In-flight guard against a double tap; the database refuses a second running job anyway.
    if (mutation.isPending) return;
    mutation.mutate({ kind, version }, {
      onSuccess: (job) => open(jobHref(job)),
      onError: () => open("/analysis"),
    });
  };
  return { launch, starting: mutation.isPending };
}

/** Each product a paused job asks about, by the name typed: its full name, or null to remove it. */
export type ProductChoices = Record<string, string | null>;

/**
 * POST /analyses/{id}/resume: the same job runs again, without a new credit. The names are
 * fixed on its version at once, so the routine is reread even if the run pauses again.
 */
export function useResumeAnalysis(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (products: ProductChoices) =>
      unwrap(api.POST("/analyses/{job_id}/resume", { params: { path: { job_id: jobId } }, body: { products } })),
    onSuccess: (job) => {
      queryClient.setQueryData(queryKeys.latestJob, job);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts }),
      ]);
    },
  });
}

/** POST /analyses/{id}/abandon: leaving a paused analysis; its credit is not given back. */
export function useAbandonAnalysis(jobId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.POST("/analyses/{job_id}/abandon", { params: { path: { job_id: jobId } } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.latestJob }),
  });
}
