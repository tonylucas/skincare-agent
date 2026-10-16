import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

// The API's jobs.STALE_AFTER: a job running longer is an orphan, reclaimed by the next start.
const STALE_AFTER_MS = 10 * 60_000;

/**
 * The status the app acts on: an orphaned running job counts as failed, so Ma peau offers
 * a new start (whose POST reclaims it) instead of waiting forever.
 */
export function jobStatus(job: AnalysisJob | null | undefined, now = Date.now()): AnalysisJob["status"] | null {
  if (!job) return null;
  if (job.status === "running" && now - Date.parse(job.created_at) > STALE_AFTER_MS) return "failed";
  return job.status;
}

/** The account's latest analysis job (RLS returns only this user's rows), or null. */
export async function fetchLatestJob(queryClient: QueryClient): Promise<AnalysisJob | null> {
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select(
      "id, kind, status, routine_version, error, analysis_id, created_at, finished_at, stage, products_done, products_total",
    )
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError("L’état de ton analyse n’a pas pu être chargé. Réessaie.", 0);
  // kind and status are plain text in database.types.ts; their checks match the API's enums.
  const job = data as AnalysisJob | null;
  const before = queryClient.getQueryData<AnalysisJob | null>(queryKeys.latestJob);
  // Once, here rather than in each subscriber: a run that just finished has saved a new
  // analysis and maybe renamed products of its version. Awaited, so Ma peau shows both.
  if (job?.status === "done" && before?.id === job.id && before.status === "running") {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.analyses }),
      queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
      // Its renames reach Mes produits too.
      queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts }),
    ]);
  }
  return job;
}

/** Latest job, polled every 2 s while it runs: survives a refresh or leaving the screen. */
export function useLatestJob() {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.latestJob,
    queryFn: () => fetchLatestJob(queryClient),
    // ponytail: polling, not Realtime; switch if the 2 s reads ever matter.
    refetchInterval: (query) => (jobStatus(query.state.data) === "running" ? 2000 : false),
  });
}
