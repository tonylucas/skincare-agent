import type { StoredAnalysis } from "@/api/types";

import { shortDate } from "@/lib/format";

import { chatThreads } from "./chatThread";

const analysis = (routine_version: number, created_at: string) =>
  ({ id: created_at, routine_version, created_at }) as StoredAnalysis;

test("one thread per version, from its latest analysis, newest first", () => {
  const threads = chatThreads([
    analysis(1, "2026-09-01T10:00:00Z"),
    analysis(2, "2026-09-10T10:00:00Z"),
    analysis(1, "2026-09-20T10:00:00Z"),
  ]);
  expect(threads.map((t) => [t.version, t.date])).toEqual([
    [1, shortDate("2026-09-20T10:00:00Z")],
    [2, shortDate("2026-09-10T10:00:00Z")],
  ]);
});
