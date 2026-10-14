import { router } from "expo-router";
import { useEffect, useState } from "react";

import { AnalysisResult } from "./AnalysisResult";
import { AnalysisWaiting } from "./AnalysisWaiting";
import { DEMO_ANALYSIS } from "./demoAnalysis";

const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

/** The example routine's run: its 3 stages, one per second, then its hardcoded result. */
export function AnalysisDemo() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage >= 3) return;
    const timer = setTimeout(() => setStage(stage + 1), 1000);
    return () => clearTimeout(timer);
  }, [stage]);
  if (stage >= 3) return <AnalysisResult analysis={DEMO_ANALYSIS} demo />;
  return <AnalysisWaiting kind="symptoms" meta="Routine d’exemple" stage={stage} demo onLeave={leave} />;
}
