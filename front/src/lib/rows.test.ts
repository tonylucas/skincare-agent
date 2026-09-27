import { analysisFromRow, versionFromRow } from "./rows";

test("a version's tag rows become days, in position order, disabled tags kept", () => {
  const version = versionFromRow({
    number: 3,
    created_at: "2026-09-26T10:00:00Z",
    adopted_at: null,
    routine_items: [
      { day: "monday", moment: "morning", position: 1, name: "SPF", active: false },
      { day: "monday", moment: "morning", position: 0, name: "Gel", active: true },
      { day: "friday", moment: "evening", position: 0, name: "Rétinol", active: true },
    ],
  });
  expect(version.version).toBe(3);
  expect(version.days?.monday?.morning).toEqual([
    { name: "Gel", active: true },
    { name: "SPF", active: false },
  ]);
  expect(version.days?.friday).toEqual({ morning: [], evening: [{ name: "Rétinol", active: true }] });
});

test("an analysis row merges its result into the columns", () => {
  const analysis = analysisFromRow({
    id: "a1",
    user_id: "u",
    routine_version: 2,
    level: "À ajuster",
    result: { adjustments: [{ change: "c", reason: "r", when: "Mardi soir" }] },
  });
  expect(analysis.id).toBe("a1");
  expect(analysis.level).toBe("À ajuster");
  expect(analysis.adjustments?.[0].when).toBe("Mardi soir");
  expect(analysis).not.toHaveProperty("user_id");
  expect(analysis).not.toHaveProperty("result");
});
