import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

// PostgREST "table not in the schema cache" / Postgres "undefined table": the
// analysis_jobs migration is not pushed yet, so there is simply no job.
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

/** The account's latest analysis job (RLS returns only this user's rows), or null. */
export async function fetchLatestJob(queryClient: QueryClient): Promise<AnalysisJob | null> {
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("id, kind, status, routine_version, error, analysis_created_at, created_at, finished_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error && MISSING_TABLE.has(error.code)) return null;
  if (error) throw new ApiError("L’état de ton analyse n’a pas pu être chargé. Réessaie.", 0);
  // kind and status are plain text in database.types.ts; their checks match the API's enums.
  const job = data as AnalysisJob | null;
  const before = queryClient.getQueryData<AnalysisJob | null>(queryKeys.latestJob);
  // Once, here rather than in each subscriber: a run that just finished has saved a new
  // analysis. Awaited, so the result screen finds it in the store.
  if (job?.status === "done" && before?.id === job.id && before.status === "running") {
    await queryClient.invalidateQueries({ queryKey: queryKeys.store });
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
    refetchInterval: (query) => (query.state.data?.status === "running" ? 2000 : false),
  });
}
