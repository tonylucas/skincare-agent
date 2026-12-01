import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import i18n from "@/i18n";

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

const day = (d: Date) => i18n.t("versions.day", { count: d.getDate(), ordinal: true });
const month = (d: Date) => d.toLocaleDateString(i18n.language, { month: "short" });

/** "Depuis le 14 oct.", "Du 1er au 14 oct.", "Du 24 sept. au 1er oct.": a version's time as the routine. */
export function adoptedPeriod(from: string, to?: string): string {
  const start = new Date(from);
  if (!to) return i18n.t("versions.since", { day: day(start), month: month(start) });
  const end = new Date(to);
  // ponytail: the year is never shown; add it when a history spans more than a year.
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  return sameMonth
    ? i18n.t("versions.periodSameMonth", { from: day(start), to: day(end), month: month(end) })
    : i18n.t("versions.period", { from: day(start), fromMonth: month(start), to: day(end), toMonth: month(end) });
}

export type Adopted = { version: RoutineVersion; period: string };

/** Every adopted version, the latest adopted first, with its time as the routine. */
export function adoptedVersions(versions: readonly RoutineVersion[]): Adopted[] {
  const adopted = versions.filter((v) => v.adopted_at).sort((a, b) => (a.adopted_at! < b.adopted_at! ? 1 : -1));
  return adopted.map((version, i) => ({
    version,
    period: adoptedPeriod(version.adopted_at!, adopted[i - 1]?.adopted_at ?? undefined),
  }));
}
