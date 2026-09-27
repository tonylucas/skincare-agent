import type { StoredAnalysis } from "@/api/types";

import { chatThreads, exchange } from "./chatThread";

jest.mock("@/api/client", () => ({ api: {} }));

const analysis = (routine_version: number, created_at: string) =>
  ({ id: created_at, routine_version, created_at }) as StoredAnalysis;

test("one thread per version, from its latest analysis, newest first", () => {
  const threads = chatThreads([
    analysis(1, "2026-09-01T10:00:00Z"),
    analysis(2, "2026-09-10T10:00:00Z"),
    analysis(1, "2026-09-20T10:00:00Z"),
  ]);
  expect(threads.map((t) => [t.version, t.analysis.created_at])).toEqual([
    [1, "2026-09-20T10:00:00Z"],
    [2, "2026-09-10T10:00:00Z"],
  ]);
});

test("an exchange is the question then the reply", () => {
  expect(exchange("Q", "R").map((m) => [m.role, m.content])).toEqual([
    ["user", "Q"],
    ["assistant", "R"],
  ]);
});
