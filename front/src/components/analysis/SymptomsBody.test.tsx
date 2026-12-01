import { fireEvent, render, screen } from "@testing-library/react-native";

import { demoAnalysis } from "./demoAnalysis";
import { SymptomsBody } from "./SymptomsBody";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));

const DEMO = demoAnalysis();

test("the first change stands alone, the others open on their reason, details stay folded", async () => {
  await render(<SymptomsBody analysis={DEMO} />);
  const [first, ...rest] = DEMO.adjustments!;
  // The first one, with its reason, is not repeated among the others.
  expect(screen.getAllByText(first.change)).toHaveLength(1);
  expect(screen.getByText(first.reason)).toBeTruthy();

  const tip = screen.getByRole("button", { name: new RegExp(rest[0].change) });
  expect(tip.props.accessibilityState.expanded).toBe(false);
  expect(screen.queryByText(rest[0].reason)).toBeNull();
  await fireEvent.press(tip);
  expect(screen.getByText(rest[0].reason)).toBeTruthy();

  const details = screen.getByRole("button", { name: /Détails de l’analyse/ });
  expect(screen.getByText("Ce qui l’explique, tes 8 produits")).toBeTruthy();
  expect(screen.queryByText("Tes produits")).toBeNull();
  await fireEvent.press(details);
  expect(screen.getByText("Tes produits")).toBeTruthy();
  expect(screen.getByText(DEMO.causes![0].label)).toBeTruthy();
});
