import { useLocalSearchParams } from "expo-router";

import { AnalysisDemo } from "@/components/analysis/AnalysisDemo";
import { AnalysisRefused } from "@/components/analysis/AnalysisRefused";
import { AnalysisRun } from "@/components/analysis/AnalysisRun";
import { AnalysisStored } from "@/components/analysis/AnalysisStored";

/**
 * /analysis?job=<id> follows a run stored as a job (waiting, failed, then the result);
 * /analysis?id=<analysis id> shows a stored analysis; /analysis?demo=1 the example routine's
 * hardcoded run; bare /analysis shows a refused start.
 */
export default function AnalysisScreen() {
  const { job, id, demo } = useLocalSearchParams<{ job?: string; id?: string; demo?: string }>();
  if (demo) return <AnalysisDemo />;
  if (id) return <AnalysisStored id={id} />;
  if (job) return <AnalysisRun id={job} />;
  return <AnalysisRefused />;
}
