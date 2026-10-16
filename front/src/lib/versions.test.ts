import type { RoutineVersion, StoredAnalysis } from "@/api/types";

import { currentOf, evaluatedVersions } from "./versions";

const v = (version: number, adopted_at: string | null): RoutineVersion => ({ version, created_at: "", adopted_at, days: {} });
const a = (routine_version: number, created_at: string) => ({ routine_version, created_at }) as StoredAnalysis;

// V1 adopted, V3 adopted then V1 adopted again: V1 is the routine.
const versions = [v(1, "2026-09-27T10:00:00Z"), v(3, "2026-09-26T10:00:00Z")];

test("the routine is the latest adopted version", () => {
  expect(currentOf(versions)?.version).toBe(1);
  expect(currentOf([])).toBeUndefined();
});

test("each evaluated version comes with its latest analysis, oldest version first", () => {
  const many = [1, 2, 3, 4, 5, 6].map((n) => v(n, `2026-09-0${n}`));
  const analyses = [a(5, "01"), a(1, "02"), a(2, "03"), a(3, "04"), a(4, "05"), a(1, "06"), a(6, "07")];
  const entries = evaluatedVersions(analyses, many);
  expect(entries.map((e) => e.version.version)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(entries[0].analysis.created_at).toBe("06");
});
