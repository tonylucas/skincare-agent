import { render, screen } from "@testing-library/react-native";

import type { StoredAnalysis } from "@/api/types";
import { Verdict } from "@/components/Verdict";

import { ComparisonBody } from "./ComparisonBody";
import { demoAnalysis } from "./demoAnalysis";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
// Reanimated needs its native worklets runtime.
jest.mock("@/components/ScoreStrip", () => ({ ScoreStrip: () => null }));

const DEMO = demoAnalysis();

const trial: StoredAnalysis = {
  ...DEMO,
  kind: "review",
  score: 7,
  level: "À ajuster",
  before_score: 6,
  verdict: "Mieux",
  improvements: ["Moins de tiraillements après le nettoyage"],
};

test("a trial reads as its verdict against the routine, then what it improves and what remains", async () => {
  await render(
    <>
      <Verdict analysis={trial} compared />
      <ComparisonBody analysis={trial} />
    </>,
  );
  // The score pair is aria-hidden: the strip carries it for screen readers.
  expect(screen.getByText("6 →", { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText("Mieux")).toBeTruthy();
  expect(screen.queryByText("À ajuster")).toBeNull();
  expect(screen.getByText("Moins de tiraillements après le nettoyage")).toBeTruthy();
  expect(screen.getByText("Ce qui reste à changer")).toBeTruthy();
  expect(screen.getByText(trial.adjustments![0].change)).toBeTruthy();
  // Nothing else: no causes nor product sheets.
  expect(screen.queryByText(/Détails de l’analyse/)).toBeNull();
});

test("outside a comparison, the verdict stays the level", async () => {
  await render(<Verdict analysis={trial} />);
  expect(screen.getByText("À ajuster")).toBeTruthy();
  expect(screen.queryByText("6 →", { includeHiddenElements: true })).toBeNull();
});
