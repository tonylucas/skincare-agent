import { useLocalSearchParams } from "expo-router";

import { AnalysisRefused } from "@/components/analysis/AnalysisRefused";
import { AnalysisRun } from "@/components/analysis/AnalysisRun";
import { AnalysisStored } from "@/components/analysis/AnalysisStored";

/**
 * /analysis?job=<id> follows a run stored as a job (waiting, failed, then the result);
 * /analysis?at=<created_at> shows a stored analysis; bare /analysis shows a refused start.
 */
export default function AnalysisScreen() {
  const { job, at } = useLocalSearchParams<{ job?: string; at?: string }>();
  if (at) return <AnalysisStored at={at} />;
  if (job) return <AnalysisRun id={job} />;
  return <AnalysisRefused />;
}
