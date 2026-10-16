import { useMemo } from "react";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { currentOf } from "@/lib/versions";

import { latestAnalysis, reviewBaseline } from "./homeSummary";
import { useAnalyses } from "./useAnalyses";
import { useRoutineVersions } from "./useRoutineVersions";

/** What the screens read from the versions and the analyses together, derived once. */
export type RoutineState = {
  versions: RoutineVersion[];
  /** "Ma routine actuelle": the latest adopted version. */
  current: RoutineVersion | undefined;
  /** The analyses of the routine's versions: a trial's evaluation is never listed. */
  analyses: StoredAnalysis[];
  /** The latest of them. */
  latest: StoredAnalysis | null;
  /** What a review is judged against, as the API's `last_symptom_analysis()`. */
  baseline: StoredAnalysis | null;
};

/** `versions` undefined (not loaded yet): the analyses are kept as they are. */
export function routineState(
  versions: readonly RoutineVersion[] | undefined,
  analyses: readonly StoredAnalysis[],
): RoutineState {
  const all = versions ?? [];
  const known = new Set(all.map((v) => v.version));
  const live = versions ? analyses.filter((a) => known.has(a.routine_version)) : [...analyses];
  return {
    versions: [...all],
    current: currentOf(all),
    analyses: live,
    latest: latestAnalysis(live),
    baseline: reviewBaseline(live),
  };
}

/** The routine state, plus both queries for their loading and error states. */
export function useRoutineState() {
  const versions = useRoutineVersions();
  const analyses = useAnalyses();
  const state = useMemo(() => routineState(versions.data, analyses.data ?? []), [versions.data, analyses.data]);
  return { ...state, queries: { versions, analyses } };
}
