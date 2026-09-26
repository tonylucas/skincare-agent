import { Redirect, router } from "expo-router";
import { useEffect } from "react";

import { AnalysisError } from "@/components/analysis/AnalysisError";
import { AnalysisLoading } from "@/components/analysis/AnalysisLoading";
import { AnalysisWaiting } from "@/components/analysis/AnalysisWaiting";
import { Screen } from "@/components/Screen";
import { jobStatus, useLatestJob } from "@/hooks/analysisJob";
import { runMeta, useLaunchAnalysis } from "@/hooks/analysisRun";
import { reviewBaseline } from "@/hooks/homeSummary";
import { useStore } from "@/hooks/useStore";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** A run followed through its job: state comes from the database, so a reload resumes it. */
export function AnalysisRun({ id }: { id: string }) {
  const latest = useLatestJob();
  const { data: store } = useStore();
  const { launch } = useLaunchAnalysis(router.replace);
  const job = latest.data?.id === id ? latest.data : null;
  const status = jobStatus(job);
  const done = job?.status === "done" ? job.analysis_created_at : null;

  useEffect(() => {
    // The store was reread when the poll saw the run finish (useLatestJob).
    if (done) router.replace({ pathname: "/analysis", params: { at: done } });
  }, [done]);

  if (latest.isPending || done) {
    return (
      <Screen contentClassName="items-center justify-center">
        <AnalysisLoading />
      </Screen>
    );
  }
  // A failed poll keeps the last job: only an error with nothing to show replaces it.
  if (latest.error && !latest.data) {
    return <AnalysisError error={latest.error} meta="Analyse" onRetry={() => latest.refetch()} />;
  }
  // Not the latest job any more (or never this account's): Ma peau shows the current state.
  if (!job || status === "done") return <Redirect href="/" />;
  const meta = runMeta(job.kind, job.routine_version);
  if (status === "failed") {
    const error = new Error(job.error ?? "Réessaie dans un instant.");
    return <AnalysisError error={error} meta={meta} onRetry={() => launch(job.kind)} />;
  }
  const baseline = job.kind === "review" && store ? reviewBaseline(store) : null;
  return (
    <AnalysisWaiting kind={job.kind} meta={meta} baselineDate={baseline?.created_at} onLeave={leave} />
  );
}
