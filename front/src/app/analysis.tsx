import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import type { Store } from "@/api/types";
import { BackLink } from "@/components/BackLink";
import { AnalysisError } from "@/components/analysis/AnalysisError";
import { AnalysisResult } from "@/components/analysis/AnalysisResult";
import { AnalysisWaiting } from "@/components/analysis/AnalysisWaiting";
import { Header } from "@/components/Header";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { usePendingAnalysis, useRunAnalysis, type AnalysisKind } from "@/hooks/analysisRun";
import { latestAnalysis, reviewBaseline } from "@/hooks/homeSummary";
import { useStore } from "@/hooks/useStore";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** /analysis?run=symptoms|review starts one; /analysis?at=<created_at> shows a stored one. */
export default function AnalysisScreen() {
  const { run, at } = useLocalSearchParams<{ run?: string; at?: string }>();
  // Read once, then dropped from the URL: a reload or a step back and forth in the
  // history must never start a second paid run.
  const [kind] = useState<AnalysisKind | null>(run === "symptoms" || run === "review" ? run : null);
  useEffect(() => {
    if (run) router.setParams({ run: undefined });
  }, [run]);

  if (at) return <Stored at={at} />;
  if (kind) return <Running kind={kind} />;
  return <Redirect href="/" />;
}

function Running({ kind }: { kind: AnalysisKind }) {
  const { data: store } = useStore();
  const mutation = useRunAnalysis();
  const pending = usePendingAnalysis();
  const count = store?.analyses?.length;
  // Analyses when this screen opened: a newer one is this run's result, even when the
  // call failed on a dropped connection or belongs to a run started before.
  const before = useRef<number | undefined>(count);
  if (before.current === undefined) before.current = count;
  const started = useRef(false);
  const attached = useRef(false);

  const start = () => {
    if (mutation.isPending) return;
    mutation.mutate(kind);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // A run is already going (left with "Continuer en arrière-plan"): wait for it instead.
    if (pending) attached.current = true;
    else start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount, on purpose
  }, []);

  useEffect(() => {
    if (pending || !store || before.current === undefined) return;
    if ((count ?? 0) > before.current) {
      const found = latestAnalysis(store.analyses ?? []);
      router.replace({ pathname: "/analysis", params: { at: found?.analysis.created_at } });
    } else if (attached.current) {
      // The run this screen waited on ended without a result: nothing to show here.
      router.replace("/");
    }
  }, [pending, count, store]);

  const meta = runMeta(kind, store);
  if (mutation.isError) return <AnalysisError error={mutation.error} meta={meta} onRetry={start} />;
  const baseline = kind === "review" && store ? reviewBaseline(store) : null;
  return (
    <AnalysisWaiting kind={kind} meta={meta} baselineDate={baseline?.created_at} onLeave={leave} />
  );
}

function runMeta(kind: AnalysisKind, store: Store | undefined): string {
  const current = Math.max(0, ...(store?.versions ?? []).map((v) => v.version));
  const version = current ? ` V${current}` : "";
  return kind === "review"
    ? `Évaluation de ta routine${version}`
    : `Analyse de tes symptômes, routine${version}`;
}

function Stored({ at }: { at: string }) {
  const { data: store, isPending } = useStore();
  const analysis = store?.analyses?.find((a) => a.created_at === at);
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
