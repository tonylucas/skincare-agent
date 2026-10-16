import { describeSymptoms, summarizeObserved } from "./concerns";

test("the analysis text lists the chips in display order, then the note", () => {
  // Same expectation as tests/test_api.py: the API composes the same text.
  expect(describeSymptoms(["redness", "shine"], " Surtout le matin ")).toBe("Peau qui brille, Rougeurs\nSurtout le matin");
  expect(describeSymptoms([], "Surtout le matin")).toBe("Surtout le matin");
  expect(describeSymptoms(["dull"], "  ")).toBe("Teint terne");
});

test("the home row names the chips and only mentions the note", () => {
  expect(summarizeObserved(["breakouts", "blackheads", "tightness"], "Surtout le matin")).toBe(
    "Boutons, points noirs, tiraillements, et une précision",
  );
  expect(summarizeObserved([], "Surtout le matin")).toBe("Surtout le matin");
  expect(summarizeObserved([], "")).toBe("");
});
