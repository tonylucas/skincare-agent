import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";

import { AnalysisError } from "@/components/analysis/AnalysisError";
import { AnalysisLoading } from "@/components/analysis/AnalysisLoading";
import { AnalysisWaiting } from "@/components/analysis/AnalysisWaiting";
import { Screen } from "@/components/Screen";
import { jobStatus, useLatestJob } from "@/hooks/analysisJob";
import { runMeta, useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineState } from "@/hooks/routineState";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** A run followed through its job: state comes from the database, so a reload resumes it. */
export function AnalysisRun({ id }: { id: string }) {
  const { trial } = useLocalSearchParams<{ trial?: string }>();
  const latest = useLatestJob();
  const { baseline } = useRoutineState();
  const { launch } = useLaunchAnalysis(router.replace);
  const job = latest.data?.id === id ? latest.data : null;
  const status = jobStatus(job);
  const done = job?.status === "done" ? job.analysis_id : null;

  useEffect(() => {
    if (done) router.replace({ pathname: "/analysis", params: { id: done, ...(trial ? { trial } : {}) } });
  }, [done, trial]);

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
  return (
    <AnalysisWaiting
      kind={job.kind}
      meta={meta}
      baselineDate={job.kind === "review" ? baseline?.created_at : undefined}
      onLeave={leave}
    />
  );
}
