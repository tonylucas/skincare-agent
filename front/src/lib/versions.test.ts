import type { RoutineVersion, StoredAnalysis } from "@/api/types";

import { adoptedVersions, currentOf, latestByVersion } from "./versions";

const v = (version: number, adopted_at: string | null): RoutineVersion => ({ version, created_at: "", adopted_at, days: {} });
const a = (routine_version: number, created_at: string) => ({ routine_version, created_at }) as StoredAnalysis;

// V1 adopted, V3 adopted then V1 adopted again: V1 is the routine.
const versions = [v(1, "2026-09-27T10:00:00Z"), v(3, "2026-09-26T10:00:00Z")];

test("the routine is the latest adopted version", () => {
  expect(currentOf(versions)?.version).toBe(1);
  expect(currentOf([])).toBeUndefined();
});

test("each version comes with its latest analysis", () => {
  const latest = latestByVersion([a(5, "01"), a(1, "02"), a(1, "06"), a(1, "03")]);
  expect(latest.get(1)?.created_at).toBe("06");
  expect(latest.get(2)).toBeUndefined();
});

test("each adopted version runs until the next one is adopted, the latest first", () => {
  const timeline = [v(1, "2026-09-24T10:00:00Z"), v(2, "2026-10-01T10:00:00Z"), v(3, "2026-10-14T10:00:00Z"), v(4, null)];
  expect(adoptedVersions(timeline).map((e) => [e.version.version, e.period])).toEqual([
    [3, "Depuis le 14 oct."],
    [2, "Du 1er au 14 oct."],
    [1, "Du 24 sept. au 1er oct."],
  ]);
});
