import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useId } from "react";

import { ApiError } from "@/api/errors";
import type { AnalysisJob } from "@/api/types";
import i18n from "@/i18n";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

// The API's jobs.STALE_AFTER: a job running longer is an orphan, reclaimed by the next start.
const STALE_AFTER_MS = 30 * 60_000;

/**
 * The status the app acts on: an orphaned running job counts as failed, so Ma peau offers
 * a new start (whose POST reclaims it) instead of waiting forever.
 */
export function jobStatus(job: AnalysisJob | null | undefined, now = Date.now()): AnalysisJob["status"] | null {
  if (!job) return null;
  if (job.status === "running" && now - Date.parse(job.started_at) > STALE_AFTER_MS) return "failed";
  return job.status;
}

/** The account's latest analysis job (RLS returns only this user's rows), or null. */
export async function fetchLatestJob(queryClient: QueryClient): Promise<AnalysisJob | null> {
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select(
      "id, kind, status, routine_version, error, refusal, refunded_at, analysis_id, created_at, started_at, finished_at, stage, products_done, products_total, pending_products, renames_left",
    )
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ApiError(i18n.t("analysis.loadJobFailed"), 0);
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

/**
 * Latest job, followed live while it runs (Supabase Realtime): survives a refresh or
 * leaving the screen, since every (re)subscription rereads the row.
 */
export function useLatestJob() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.latestJob,
    queryFn: () => fetchLatestJob(queryClient),
  });
  const job = query.data;
  // Followed while it runs, and a medical refusal until its refund lands: the job fails
  // first, the credit goes back in a second update, which the refusal screen shows. An
  // off-topic refusal keeps its credit: nothing more to wait for.
  const awaitingRefund = job?.status === "failed" && job.refusal === "medical_sign" && !job.refunded_at;
  const running = jobStatus(job) === "running" || awaitingRefund ? job?.id : undefined;
  // One topic per subscriber: Ma peau and the waiting screen are mounted together, and
  // realtime-js hands back the existing channel for a topic already open.
  const topic = `analysis_job:${useId()}`;

  useEffect(() => {
    if (!running) return;
    const reread = () => queryClient.invalidateQueries({ queryKey: queryKeys.latestJob });
    const channel = supabase
      .channel(topic)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "analysis_jobs", filter: `id=eq.${running}` },
        ({ new: row }) => {
          // Progress lands as is; the end goes through the read, which refreshes Ma peau.
          if ((row as AnalysisJob).status === "running") {
            queryClient.setQueryData(queryKeys.latestJob, row as AnalysisJob);
          } else void reread();
        },
      )
      // SUBSCRIBED comes before the server listens to Postgres (about 2 s on a cold
      // stack): an update in between is never sent, and a job that ended there left the
      // screen waiting for good. Read again once the server says it listens.
      .on("system", {}, (payload: { extension: string; status: string }) => {
        if (payload.extension === "postgres_changes" && payload.status === "ok") void reread();
      })
      // Also after a reconnection: whatever changed while offline is read back.
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void reread();
      });
    return () => void supabase.removeChannel(channel);
  }, [running, topic, queryClient]);

  // ponytail: no poll left to re-evaluate jobStatus, so a job orphaned without a server
  // restart (never seen: a restart's sweep fails it, and Realtime brings that) shows as
  // stale only on the next read. Add a one-shot timer at STALE_AFTER_MS if it ever happens.
  return query;
}
