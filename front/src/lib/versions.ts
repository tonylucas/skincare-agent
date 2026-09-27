import type { RoutineVersion, StoredAnalysis } from "@/api/types";

// Which version is the routine and which are trials: read from `adopted_at`, as the API
// decides it (latest adopted = the routine). Deleted versions never reach the front.

/** "Ma routine actuelle": the latest adopted version. */
export function currentOf(versions: readonly RoutineVersion[]): RoutineVersion | undefined {
  return versions.reduce<RoutineVersion | undefined>(
    (best, v) => (v.adopted_at && (!best || v.adopted_at > best.adopted_at!) ? v : best),
    undefined,
  );
}

/** Trials, newest first. */
export const trialsOf = (versions: readonly RoutineVersion[]) =>
  versions.filter((v) => !v.adopted_at).reverse();

/** The latest analysis of each version, keyed by version number. */
export function latestByVersion(analyses: readonly StoredAnalysis[]): Map<number, StoredAnalysis> {
  const latest = new Map<number, StoredAnalysis>();
  for (const a of analyses) {
    const known = latest.get(a.routine_version);
    if (!known || (a.created_at ?? "") > (known.created_at ?? "")) latest.set(a.routine_version, a);
  }
  return latest;
}

/**
 * The analyses of the routine's history (adopted versions): what Ma peau shows. A trial's
 * evaluation stays with the trial until it is adopted.
 */
export function routineAnalyses(analyses: readonly StoredAnalysis[], versions: readonly RoutineVersion[]) {
  const adopted = new Set(versions.filter((v) => v.adopted_at).map((v) => v.version));
  return analyses.filter((a) => adopted.has(a.routine_version));
}

/** The last `count` evaluated versions, oldest first, each with its latest analysis. */
export function lastEvaluated(
  analyses: readonly StoredAnalysis[],
  versions: readonly RoutineVersion[],
  count = 4,
): { version: RoutineVersion; analysis: StoredAnalysis }[] {
  const latest = latestByVersion(analyses);
  return versions
    .filter((v) => latest.has(v.version))
    .map((version) => ({ version, analysis: latest.get(version.version)! }))
    .sort((a, b) => (a.analysis.created_at ?? "").localeCompare(b.analysis.created_at ?? ""))
    .slice(-count)
    .sort((a, b) => a.version.version - b.version.version);
}
