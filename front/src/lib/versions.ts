import type { RoutineVersion, StoredAnalysis } from "@/api/types";

// Which version is the routine: read from `adopted_at`, as the API decides it (latest
// adopted = the routine). Only adopted versions reach the front: a trial never is listed.

/** "Ma routine actuelle": the latest adopted version. */
export function currentOf(versions: readonly RoutineVersion[]): RoutineVersion | undefined {
  return versions.reduce<RoutineVersion | undefined>(
    (best, v) => (v.adopted_at && (!best || v.adopted_at > best.adopted_at!) ? v : best),
    undefined,
  );
}

/** The latest analysis of each version, keyed by version number. */
export function latestByVersion(analyses: readonly StoredAnalysis[]): Map<number, StoredAnalysis> {
  const latest = new Map<number, StoredAnalysis>();
  for (const a of analyses) {
    const known = latest.get(a.routine_version);
    if (!known || (a.created_at ?? "") > (known.created_at ?? "")) latest.set(a.routine_version, a);
  }
  return latest;
}

export type Evaluated = { version: RoutineVersion; analysis: StoredAnalysis };

/** Every evaluated version, oldest first, each with its latest analysis. */
export function evaluatedVersions(
  analyses: readonly StoredAnalysis[],
  versions: readonly RoutineVersion[],
): Evaluated[] {
  const latest = latestByVersion(analyses);
  return versions
    .filter((v) => latest.has(v.version))
    .map((version) => ({ version, analysis: latest.get(version.version)! }))
    .sort((a, b) => a.version.version - b.version.version);
}

/**
 * The selector's cells (V3-Barre-versions): `count` at most, oldest first. The routine is
 * pinned, the others are the latest versions; `hidden` are behind « ··· ».
 */
export function selectorCells(entries: readonly Evaluated[], current: number | undefined, count = 4) {
  const pinned = entries.find((e) => e.version.version === current);
  const latest = entries.filter((e) => e !== pinned).slice(-(pinned ? count - 1 : count));
  const shown = (pinned ? [pinned, ...latest] : latest).sort((a, b) => a.version.version - b.version.version);
  return { shown, hidden: entries.length - shown.length };
}
