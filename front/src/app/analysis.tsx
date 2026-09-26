import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";

import { BackLink } from "@/components/BackLink";
import { AnalysisError } from "@/components/analysis/AnalysisError";
import { AnalysisResult } from "@/components/analysis/AnalysisResult";
import { AnalysisWaiting } from "@/components/analysis/AnalysisWaiting";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { useLatestJob } from "@/hooks/analysisJob";
import { useLaunchAnalysis, useStartError, type AnalysisKind } from "@/hooks/analysisRun";
import { reviewBaseline } from "@/hooks/homeSummary";
import { useStore } from "@/hooks/useStore";
import { sameInstant } from "@/lib/format";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/**
 * /analysis?job=<id> follows a run stored as a job (waiting, failed, then the result);
 * /analysis?at=<created_at> shows a stored analysis; bare /analysis shows a refused start.
 */
export default function AnalysisScreen() {
  const { job, at } = useLocalSearchParams<{ job?: string; at?: string }>();
  if (at) return <Stored at={at} />;
  if (job) return <Job id={job} />;
  return <Refused />;
}

/** State comes from the database, so leaving and coming back (or a reload) resumes it. */
function Job({ id }: { id: string }) {
  const latest = useLatestJob();
  const { data: store } = useStore();
  const { launch } = useLaunchAnalysis(router.replace);
  const job = latest.data?.id === id ? latest.data : null;
  const done = job?.status === "done" ? job.analysis_created_at : null;

  useEffect(() => {
    // The store was reread when the poll saw the run finish (useLatestJob).
    if (done) router.replace({ pathname: "/analysis", params: { at: done } });
  }, [done]);

  if (latest.isPending || done) return <Loading />;
  if (latest.error) {
    return <AnalysisError error={latest.error} meta="Analyse" onRetry={() => latest.refetch()} />;
  }
  // Not the latest job any more (or never this account's): Ma peau shows the current state.
  if (!job || job.status === "done") return <Redirect href="/" />;
  const meta = runMeta(job.kind, job.routine_version);
  if (job.status === "failed") {
    const error = new Error(job.error ?? "Réessaie dans un instant.");
    return <AnalysisError error={error} meta={meta} onRetry={() => launch(job.kind)} />;
  }
  const baseline = job.kind === "review" && store ? reviewBaseline(store) : null;
  return (
    <AnalysisWaiting kind={job.kind} meta={meta} baselineDate={baseline?.created_at} onLeave={leave} />
  );
}

/** A start the API refused (quota, pause, offline…); gone after a reload. */
function Refused() {
  const refused = useStartError();
  const { data: store } = useStore();
  const { launch } = useLaunchAnalysis(router.replace);
  if (!refused) return <Redirect href="/" />;
  const version = store?.versions?.at(-1)?.version;
  return (
    <AnalysisError
      error={refused.error}
      meta={runMeta(refused.kind, version)}
      onRetry={() => launch(refused.kind)}
    />
  );
}

function runMeta(kind: AnalysisKind, version: number | undefined): string {
  const v = version ? ` V${version}` : "";
  return kind === "review" ? `Évaluation de ta routine${v}` : `Analyse de tes symptômes, routine${v}`;
}

function Loading() {
  return (
    <Screen contentClassName="items-center justify-center">
      <ActivityIndicator accessibilityLabel="Chargement de l’analyse" />
    </Screen>
  );
}

function Stored({ at }: { at: string }) {
  const { data: store, isPending } = useStore();
  const analysis = store?.analyses?.find((a) => !!a.created_at && sameInstant(a.created_at, at));
  if (analysis) return <AnalysisResult analysis={analysis} />;
  return (
    <Screen
      header={
        <Header back>
          <BackLink label="Ma peau" onPress={leave} />
        </Header>
      }
      contentClassName="gap-4 pt-7"
    >
      {isPending ? (
        <View className="items-center pt-10">
          <ActivityIndicator accessibilityLabel="Chargement de l’analyse" />
        </View>
      ) : (
        <>
          <Text variant="display">Analyse introuvable.</Text>
          <Text tone="ink2">
            Elle ne figure pas dans tes données. Reviens à Ma peau pour
            retrouver tes analyses.
          </Text>
        </>
      )}
    </Screen>
  );
}
