import type { RoutineVersion, StoredAnalysis } from "@/api/types";

import { currentOf, evaluatedVersions, routineAnalyses, selectorCells, trialsOf } from "./versions";

const v = (version: number, adopted_at: string | null): RoutineVersion => ({ version, created_at: "", adopted_at, days: {} });
const a = (routine_version: number, created_at: string) => ({ routine_version, created_at }) as StoredAnalysis;

// V1 adopted, V2 a trial, V3 adopted then V1 adopted again: V1 is the routine.
const versions = [v(1, "2026-09-27T10:00:00Z"), v(2, null), v(3, "2026-09-26T10:00:00Z"), v(4, null)];

test("the routine is the latest adopted version, trials are the others, newest first", () => {
  expect(currentOf(versions)?.version).toBe(1);
  expect(trialsOf(versions).map((t) => t.version)).toEqual([4, 2]);
  expect(currentOf([])).toBeUndefined();
});

test("Ma peau leaves the trials' evaluations out", () => {
  const analyses = [a(1, "1"), a(2, "2"), a(3, "3")];
  expect(routineAnalyses(analyses, versions).map((x) => x.routine_version)).toEqual([1, 3]);
});

test("the selector pins the routine, then the latest versions; the rest is hidden", () => {
  const many = [1, 2, 3, 4, 5, 6].map((n) => v(n, null));
  const analyses = [a(5, "01"), a(1, "02"), a(2, "03"), a(3, "04"), a(4, "05"), a(1, "06"), a(6, "07")];
  const entries = evaluatedVersions(analyses, many);
  expect(entries.map((e) => e.version.version)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(entries[0].analysis.created_at).toBe("06");
  const cells = (current?: number) => {
    const { shown, hidden } = selectorCells(entries, current);
    return [shown.map((e) => e.version.version), hidden];
  };
  expect(cells(2)).toEqual([[2, 4, 5, 6], 2]);
  expect(cells(5)).toEqual([[3, 4, 5, 6], 2]);
  expect(cells()).toEqual([[3, 4, 5, 6], 2]);
  expect(selectorCells(entries.slice(0, 3), 1)).toEqual({ shown: entries.slice(0, 3), hidden: 0 });
});
