import type { Adjustment, Analysis, Store } from "@/api/types";

const PRIORITY_RANK: Record<Adjustment["priority"], number> = {
  haute: 0,
  moyenne: 1,
  basse: 2,
};

/** Most recent analysis by created_at, with its index in store.analyses (the fallback key). */
export function latestAnalysis(
  analyses: readonly Analysis[],
): { analysis: Analysis; index: number } | null {
  let best: { analysis: Analysis; index: number } | null = null;
  analyses.forEach((analysis, index) => {
    if (
      !best ||
      (analysis.created_at ?? "") >= (best.analysis.created_at ?? "")
    )
      best = { analysis, index };
  });
  return best;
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
export function hasActiveProduct(store: Store): boolean {
  const days = store.versions?.at(-1)?.days ?? {};
  return Object.values(days).some((day) =>
    [...(day.morning ?? []), ...(day.evening ?? [])].some(
      (item) => item.active,
    ),
  );
}

/** The analysis a review is judged against, as the API's `last_symptom_analysis()`. */
export function reviewBaseline(store: Store): Analysis | null {
  const found = (store.analyses ?? []).filter((a) => a.kind !== "review" && (a.products?.length ?? 0) > 0);
  return latestAnalysis(found)?.analysis ?? null;
}

/** A review needs a symptom analysis that researched products (the API's baseline). */
export function hasReviewBaseline(store: Store): boolean {
  return reviewBaseline(store) !== null;
}
