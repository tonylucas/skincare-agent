import type { Adjustment, RoutineVersion, StoredAnalysis } from "@/api/types";

import {
  changeNote,
  firstAdjustment,
  hasActiveProduct,
  latestAnalysis,
  reviewBaseline,
  routineCaption,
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

describe("changeNote", () => {
  const latest = {
    routine_version: 1,
    symptoms: "Rougeurs\nSurtout le matin",
    profile: "Peau sèche",
  } as StoredAnalysis;
  const same = { concerns: ["redness" as const], symptoms: "Surtout le matin ", profile: "Peau sèche" };
  const ROUTINE = "Ta routine a changé depuis ta dernière analyse.";
  const OBSERVED = "Ce qui te gêne a changé depuis ta dernière analyse.";

  it("is null for the same version, symptoms and profile, or without an analysis", () => {
    expect(changeNote(latest, 1, same)).toBeNull();
    expect(changeNote(null, 1, same)).toBeNull();
  });

  it("ignores spaces and case", () => {
    expect(changeNote(latest, 1, { ...same, symptoms: " surtout  le MATIN", profile: "peau sèche" })).toBeNull();
  });

  it("says what changed since the latest analysis", () => {
    expect(changeNote(latest, 2, same)).toBe(ROUTINE);
    expect(changeNote(latest, 1, { ...same, symptoms: "Le soir" })).toBe(OBSERVED);
    expect(changeNote(latest, 1, { ...same, concerns: ["redness", "breakouts"] })).toBe(OBSERVED);
    expect(changeNote(latest, 1, { ...same, profile: "Peau mixte" })).toBe(OBSERVED);
    expect(changeNote(latest, 2, { ...same, concerns: [] })).toBe(
      "Ta routine et ce qui te gêne ont changé depuis ta dernière analyse.",
    );
  });
});

describe("routineCaption", () => {
  const version = (days: object) => ({ version: 1, days }) as unknown as RoutineVersion;
  const item = (name: string, active = true) => ({ name, active });

  it("counts the distinct active products of each moment", () => {
    const days = {
      monday: { morning: [item("Gel"), item("Crème")], evening: [item("Gel")] },
      tuesday: { morning: [item("Gel"), item("Sérum", false)] },
    };
    expect(routineCaption(version(days))).toBe("2 produits le matin, 1 le soir");
    expect(routineCaption(version({ monday: { evening: [item("Gel")] } }))).toBe("1 produit le soir");
    expect(routineCaption(undefined)).toBe("");
  });
});
