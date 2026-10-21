import type { StoredAnalysis } from "@/api/types";
import { shortDate } from "@/lib/format";
import { latestByVersion } from "@/lib/versions";

/** A conversation the user can open: one per routine version that has an analysis. */
export type ChatThread = {
  version: number;
  /** "22 sept.", as in the header chip of the mockup. */
  date: string;
};

/** Threads newest first: the first one is the default (the latest analysis overall). */
export function chatThreads(analyses: readonly StoredAnalysis[]): ChatThread[] {
  return [...latestByVersion(analyses).values()]
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
    .map((analysis) => ({
      version: analysis.routine_version,
      date: shortDate(analysis.created_at),
    }));
}
