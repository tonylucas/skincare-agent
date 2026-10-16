import type { Adjustment, RoutineVersion, StoredAnalysis } from "@/api/types";
import { describeSymptoms } from "@/lib/concerns";
import { activeNames, MOMENTS, toWeek } from "@/lib/routine";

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

// Spaces and case do not make a change.
const norm = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Ma peau's note above "Analyser ma peau": what changed since the latest analysis, null
 * when nothing did (or there is no analysis yet): rerunning it would then repeat it. The profile is edited in the same sheet as the concerns, so it
 * counts as "ce qui te gêne".
 */
export function changeNote(
  latest: StoredAnalysis | null,
  currentVersion: number | null,
  context: Profile,
): string | null {
  if (!latest) return null;
  const routine = latest.routine_version !== currentVersion;
  const observed =
    norm(latest.symptoms) !== norm(describeSymptoms(context.concerns, context.symptoms)) ||
    norm(latest.profile ?? "") !== norm(context.profile);
  if (routine && observed) return "Ta routine et ce qui te gêne ont changé depuis ta dernière analyse.";
  if (routine) return "Ta routine a changé depuis ta dernière analyse.";
  if (observed) return "Ce qui te gêne a changé depuis ta dernière analyse.";
  return null;
}

const products = (n: number) => `${n} produit${n > 1 ? "s" : ""}`;

/** "4 produits le matin, 3 le soir": the distinct active products of each moment, over the week. */
export function routineCaption(version: RoutineVersion | undefined): string {
  const days = Object.values(toWeek(version?.days));
  const [morning, evening] = MOMENTS.map((moment) => new Set(days.flatMap((day) => activeNames(day[moment]))).size);
  if (!evening) return morning ? `${products(morning)} le matin` : "";
  return morning ? `${products(morning)} le matin, ${evening} le soir` : `${products(evening)} le soir`;
}
