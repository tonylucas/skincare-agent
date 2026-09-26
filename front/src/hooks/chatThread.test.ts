import type { Analysis, Store } from "@/api/types";

import { chatThreads, messagesFor, withExchange } from "./chatThread";

jest.mock("@/api/client", () => ({ api: {} }));

const analysis = (routine_version: number, created_at: string) => ({ routine_version, created_at }) as Analysis;

test("one thread per version, from its latest analysis, newest first", () => {
  const store = {
    analyses: [
      analysis(1, "2026-09-01T10:00:00Z"),
      analysis(2, "2026-09-10T10:00:00Z"),
      analysis(1, "2026-09-20T10:00:00Z"),
    ],
    conversations: [{ routine_version: 2, messages: [{ role: "user", content: "Salut" }] }],
  } as Store;
  const threads = chatThreads(store);
  expect(threads.map((t) => [t.version, t.analysis.created_at])).toEqual([
    [1, "2026-09-20T10:00:00Z"],
    [2, "2026-09-10T10:00:00Z"],
  ]);
  expect(messagesFor(store, 2)).toHaveLength(1);
  expect(messagesFor(store, 1)).toEqual([]);
});

test("an exchange is appended to its thread, or starts one", () => {
  const store = { conversations: [{ routine_version: 2, messages: [{ role: "user", content: "Salut" }] }] } as Store;
  expect(messagesFor(withExchange(store, 2, "Q", "R"), 2).map((m) => m.content)).toEqual(["Salut", "Q", "R"]);
  expect(messagesFor(withExchange(store, 3, "Q", "R"), 3).map((m) => m.role)).toEqual(["user", "assistant"]);
});
