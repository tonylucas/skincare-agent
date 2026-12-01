import { Redirect, router, useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { AnalysisError } from "@/components/analysis/AnalysisError";
import { AnalysisLoading } from "@/components/analysis/AnalysisLoading";
import { AnalysisMedical } from "@/components/analysis/AnalysisMedical";
import { AnalysisOffTopic } from "@/components/analysis/AnalysisOffTopic";
import { AnalysisPaused } from "@/components/analysis/AnalysisPaused";
import { AnalysisWaiting } from "@/components/analysis/AnalysisWaiting";
import { Screen } from "@/components/Screen";
import { jobStatus, useLatestJob } from "@/hooks/analysisJob";
import { runMeta, useLaunchAnalysis } from "@/hooks/analysisRun";
import { useRoutineState } from "@/hooks/routineState";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** A run followed through its job: state comes from the database, so a reload resumes it. */
export function AnalysisRun({ id }: { id: string }) {
  const { t } = useTranslation();
  const latest = useLatestJob();
  const { versions, queries } = useRoutineState();
  const navigation = useNavigation();
  const { launch } = useLaunchAnalysis(router.replace);
  const job = latest.data?.id === id ? latest.data : null;
  const status = jobStatus(job);
  const done = job?.status === "done" ? job.analysis_id : null;
  // A trial's run (its version is not adopted) is waited for on screen, never in the
  // background: its result would be reachable nowhere else. Only the result replaces it.
  const trial = !!job && !!queries.versions.data && !versions.some((v) => v.version === job.routine_version);
  usePreventRemove(trial && status === "running", ({ data }) => {
    if (data.action.type === "REPLACE") navigation.dispatch(data.action);
  });

  useEffect(() => {
    if (done) router.replace({ pathname: "/analysis", params: { id: done } });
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
    return <AnalysisError error={latest.error} meta={t("analysis.meta.analysis")} onRetry={() => latest.refetch()} />;
  }
  // Not the latest job any more (or never this account's): Ma peau shows the current state.
  if (!job || status === "done" || status === "abandoned") return <Redirect href="/" />;
  const meta = runMeta(job.kind, job.routine_version);
  // A refusal, not an outage: retrying would only be refused again.
  if (status === "failed" && job.refusal === "medical_sign") return <AnalysisMedical job={job} />;
  if (status === "failed" && job.refusal === "off_topic") return <AnalysisOffTopic job={job} />;
  if (status === "failed") {
    const error = new Error(job.error ?? t("analysis.retryLater"));
    return <AnalysisError error={error} meta={meta} onRetry={() => launch(job.kind, job.kind === "review" ? job.routine_version : undefined)} />;
  }
  if (status === "paused") return <AnalysisPaused job={job} meta={trial ? t("analysis.trialCompared") : meta} />;
  return (
    <AnalysisWaiting
      kind={job.kind}
      meta={trial ? t("analysis.trialCompared") : meta}
      trial={trial}
      stage={job.stage}
      productsDone={job.products_done}
      productsTotal={job.products_total}
      onLeave={leave}
    />
  );
}
