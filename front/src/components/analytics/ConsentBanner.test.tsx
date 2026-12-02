import { fireEvent, render, screen } from "@testing-library/react-native";

import { ConsentBanner } from "./ConsentBanner";

jest.mock("@/components/Icon", () => ({ Icon: () => null }));
let mockPath = "/";
jest.mock("expo-router", () => ({ router: { push: jest.fn() }, usePathname: () => mockPath }));
let mockStatus: "granted" | "denied" | "pending" | null = "pending";
const mockSetConsent = jest.fn((granted: boolean) => {
  mockStatus = granted ? "granted" : "denied";
});
jest.mock("@/lib/analytics", () => ({
  consentStatus: () => mockStatus,
  setConsent: (granted: boolean) => mockSetConsent(granted),
}));

beforeEach(() => {
  mockPath = "/";
  mockStatus = "pending";
  mockSetConsent.mockClear();
});

test("asks once, and goes away with the answer", async () => {
  await render(<ConsentBanner />);
  await fireEvent.press(screen.getByRole("button", { name: "D’accord" }));
  expect(mockSetConsent).toHaveBeenCalledWith(true);
  expect(screen.queryByRole("button", { name: "D’accord" })).toBeNull();
});

test("a refusal is recorded too", async () => {
  await render(<ConsentBanner />);
  await fireEvent.press(screen.getByRole("button", { name: "Non merci" }));
  expect(mockSetConsent).toHaveBeenCalledWith(false);
});

test("nothing to ask without analytics or once answered", async () => {
  mockStatus = null;
  const { rerender } = await render(<ConsentBanner />);
  expect(screen.toJSON()).toBeNull();
  mockStatus = "denied";
  await rerender(<ConsentBanner />);
  expect(screen.toJSON()).toBeNull();
});

test("the privacy policy it links to is not covered", async () => {
  mockPath = "/privacy";
  await render(<ConsentBanner />);
  expect(screen.toJSON()).toBeNull();
});
