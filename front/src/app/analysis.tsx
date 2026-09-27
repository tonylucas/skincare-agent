import { useLocalSearchParams } from "expo-router";

import { AnalysisRefused } from "@/components/analysis/AnalysisRefused";
import { AnalysisRun } from "@/components/analysis/AnalysisRun";
import { AnalysisStored } from "@/components/analysis/AnalysisStored";

/**
 * /analysis?job=<id> follows a run stored as a job (waiting, failed, then the result);
 * /analysis?id=<analysis id> shows a stored analysis; bare /analysis shows a refused start.
 */
export default function AnalysisScreen() {
  const { job, id } = useLocalSearchParams<{ job?: string; id?: string }>();
  if (id) return <AnalysisStored id={id} />;
  if (job) return <AnalysisRun id={job} />;
  return <AnalysisRefused />;
}
