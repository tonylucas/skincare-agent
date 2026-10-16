import type { Adjustment, RoutineVersion, StoredAnalysis } from "@/api/types";
import { describeSymptoms } from "@/lib/concerns";

import type { Profile } from "./useProfile";

const PRIORITY_RANK: Record<Adjustment["priority"], number> = {
  haute: 0,
  moyenne: 1,
  basse: 2,
};

/** Most recent analysis by created_at. */
export function latestAnalysis(
  analyses: readonly StoredAnalysis[],
): StoredAnalysis | null {
  return analyses.reduce<StoredAnalysis | null>(
    (best, a) =>
      !best || (a.created_at ?? "") > (best.created_at ?? "") ? a : best,
    null,
  );
}

/** The adjustment to do first: highest priority, ties keep the analysis order. */
export function firstAdjustment(
  adjustments: readonly Adjustment[] | undefined,
): Adjustment | null {
  if (!adjustments?.length) return null;
  return adjustments.reduce((best, a) =>
    PRIORITY_RANK[a.priority] < PRIORITY_RANK[best.priority] ? a : best,
  );
}

/** Same rule as the API's `current.products()`: at least one active item on any day. */
export function hasActiveProduct(version: RoutineVersion | undefined): boolean {
  const days = version?.days ?? {};
  return Object.values(days).some((day) =>
    [...(day.morning ?? []), ...(day.evening ?? [])].some(
      (item) => item.active,
    ),
  );
}

/** The analysis a review is judged against, as the API's `last_symptom_analysis()`. */
export function reviewBaseline(
  analyses: readonly StoredAnalysis[],
): StoredAnalysis | null {
  return latestAnalysis(analyses.filter((a) => a.kind === "symptoms"));
}

/** The latest analysis already covers this routine version, these symptoms and this profile: rerunning it would repeat it. */
export function isUpToDate(
  latest: StoredAnalysis | null,
  currentVersion: number | null,
  context: Profile,
): boolean {
  return (
    !!latest &&
    latest.routine_version === currentVersion &&
    latest.symptoms.trim() === describeSymptoms(context.concerns, context.symptoms) &&
    (latest.profile ?? "").trim() === context.profile.trim()
  );
}
