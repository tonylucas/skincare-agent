import type { Adjustment, RoutineVersion, StoredAnalysis } from "@/api/types";

import {
  firstAdjustment,
  hasActiveProduct,
  isUpToDate,
  latestAnalysis,
  reviewBaseline,
} from "./homeSummary";

const adj = (priority: Adjustment["priority"], change: string) =>
  ({ priority, change, reason: "", moment: "both", when: "" }) as Adjustment;

const analysis = (
  created_at: string,
  kind: "symptoms" | "review" = "symptoms",
) => ({ id: created_at, created_at, kind }) as StoredAnalysis;

describe("latestAnalysis", () => {
  it("picks the newest by created_at, not the last in the list", () => {
    const list = [
      analysis("2026-09-22T10:00:00Z"),
      analysis("2026-09-20T10:00:00Z"),
    ];
    expect(latestAnalysis(list)?.created_at).toBe("2026-09-22T10:00:00Z");
  });

  it("returns null without analyses", () => {
    expect(latestAnalysis([])).toBeNull();
  });
});

describe("reviewBaseline", () => {
  it("is the latest symptoms analysis, never a review", () => {
    const list = [
      analysis("2026-09-23T10:00:00Z", "review"),
      analysis("2026-09-22T10:00:00Z"),
    ];
    expect(reviewBaseline(list)?.created_at).toBe("2026-09-22T10:00:00Z");
    expect(
      reviewBaseline([analysis("2026-09-23T10:00:00Z", "review")]),
    ).toBeNull();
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
  const version = (active: boolean) =>
    ({
      version: 1,
      days: { monday: { morning: [{ name: "Gel", active }] } },
    }) as unknown as RoutineVersion;

  it("ignores inactive products", () => {
    expect(hasActiveProduct(version(false))).toBe(false);
    expect(hasActiveProduct(version(true))).toBe(true);
    expect(hasActiveProduct(undefined)).toBe(false);
  });
});

describe("isUpToDate", () => {
  const latest = {
    routine_version: 1,
    symptoms: "Rougeurs\nSurtout le matin",
    profile: "Peau sèche",
  } as StoredAnalysis;
  const same = { concerns: ["redness" as const], symptoms: "Surtout le matin ", profile: "Peau sèche" };

  it("is true for the same version, symptoms and profile", () => {
    expect(isUpToDate(latest, 1, same)).toBe(true);
  });

  it("is false once the routine, the symptoms or the profile changed", () => {
    expect(isUpToDate(latest, 2, same)).toBe(false);
    expect(isUpToDate(latest, 1, { ...same, symptoms: "Le soir" })).toBe(false);
    expect(isUpToDate(latest, 1, { ...same, concerns: ["redness", "breakouts"] })).toBe(false);
    expect(isUpToDate(latest, 1, { ...same, profile: "Peau mixte" })).toBe(false);
  });

  it("is false without an analysis", () => {
    expect(isUpToDate(null, 1, same)).toBe(false);
  });
});
