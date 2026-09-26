import { Redirect, router } from "expo-router";

import { AnalysisError } from "@/components/analysis/AnalysisError";
import { runMeta, useLaunchAnalysis, useStartError } from "@/hooks/analysisRun";
import { useStore } from "@/hooks/useStore";

/** A start the API refused (quota, pause, offline…); gone after a reload. */
export function AnalysisRefused() {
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
