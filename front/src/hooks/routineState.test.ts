import type { RoutineVersion, StoredAnalysis } from "@/api/types";

import { routineState } from "./routineState";

// The module also holds the hook, whose queries import the Supabase client.
jest.mock("@/lib/supabase", () => ({ supabase: {} }));

const version = (n: number, adopted: string | null): RoutineVersion => ({ version: n, adopted_at: adopted, days: {} });
const analysis = (id: string, v: number, kind: "symptoms" | "review", at: string) =>
  ({ id, routine_version: v, kind, created_at: at }) as StoredAnalysis;

test("the routine, its trials and the analyses shown are derived from the same data", () => {
  // V1 then V2 adopted, V3 a trial; V4 was a trial since deleted.
  const versions = [version(1, "2026-09-01"), version(2, "2026-09-10"), version(3, null)];
  const analyses = [
    analysis("a", 1, "symptoms", "2026-09-02"),
    analysis("b", 2, "review", "2026-09-11"),
    analysis("c", 3, "review", "2026-09-12"),
    analysis("d", 4, "review", "2026-09-13"),
  ];

  const state = routineState(versions, analyses);

  expect(state.current?.version).toBe(2);
  expect(state.trials.map((v) => v.version)).toEqual([3]);
  expect(state.analyses.map((a) => a.id)).toEqual(["a", "b", "c"]);
  expect(state.latestOf.get(3)?.id).toBe("c");
  // Ma peau shows the routine's latest, not the trial's evaluation.
  expect(state.latest?.id).toBe("b");
  // A review is never the baseline of another review.
  expect(state.baseline?.id).toBe("a");
});

test("before the versions load, every analysis is kept", () => {
  const state = routineState(undefined, [analysis("a", 9, "symptoms", "2026-09-02")]);
  expect(state.analyses.map((a) => a.id)).toEqual(["a"]);
  expect(state.current).toBeUndefined();
});
