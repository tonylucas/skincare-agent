import type { Adjustment, Analysis, Store } from "@/api/types";

import {
  firstAdjustment,
  hasActiveProduct,
  latestAnalysis,
} from "./homeSummary";

const adj = (priority: Adjustment["priority"], change: string) =>
  ({ priority, change, reason: "", moment: "both", when: "" }) as Adjustment;

const analysis = (created_at: string) => ({ created_at }) as Analysis;

describe("latestAnalysis", () => {
  it("picks the newest by created_at, not the last in the list", () => {
    const list = [
      analysis("2026-09-22T10:00:00Z"),
      analysis("2026-09-20T10:00:00Z"),
    ];
    expect(latestAnalysis(list)?.index).toBe(0);
  });

  it("returns null without analyses", () => {
    expect(latestAnalysis([])).toBeNull();
  });
});

describe("firstAdjustment", () => {
  it("takes the highest priority, first one on ties", () => {
    const list = [
      adj("basse", "a"),
      adj("haute", "b"),
      adj("haute", "c"),
      adj("moyenne", "d"),
    ];
    expect(firstAdjustment(list)?.change).toBe("b");
  });
});

describe("hasActiveProduct", () => {
  const store = (active: boolean) =>
    ({
      versions: [
        {
          version: 1,
          days: { monday: { morning: [{ name: "Gel", active }] } },
        },
      ],
    }) as unknown as Store;

  it("ignores inactive products", () => {
    expect(hasActiveProduct(store(false))).toBe(false);
    expect(hasActiveProduct(store(true))).toBe(true);
  });
});
