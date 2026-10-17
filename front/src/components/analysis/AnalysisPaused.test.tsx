import { fireEvent, render, screen } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import type { AnalysisJob } from "@/api/types";

import { AnalysisPaused } from "./AnalysisPaused";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
jest.mock("expo-router", () => ({ useNavigation: () => ({ goBack: jest.fn(), dispatch: jest.fn() }) }));
jest.mock("expo-router/react-navigation", () => ({ usePreventRemove: jest.fn() }));
jest.mock("react-native-gesture-handler", () => ({}));
jest.mock("@/components/ScoreStrip", () => ({ ScoreStrip: () => null }));
jest.mock("@/components/account/BirthDate", () => ({ BirthDateForm: () => null }));
const mockResume = jest.fn();
jest.mock("@/hooks/analysisRun", () => ({
  useResumeAnalysis: () => ({ mutate: mockResume, isPending: false, error: null }),
  useAbandonAnalysis: () => ({ mutate: jest.fn() }),
}));

const job: AnalysisJob = {
  id: "job-1",
  kind: "symptoms",
  status: "paused",
  routine_version: 24,
  error: null,
  analysis_id: null,
  created_at: "2026-10-17T10:00:00Z",
  started_at: "2026-10-17T10:00:00Z",
  finished_at: null,
  stage: 0,
  products_done: 8,
  products_total: 8,
  pending_products: [
    { name: "crème Nivea", category: "ambigu" },
    { name: "truc du matin", category: "introuvable" },
  ],
};

test("every product needs a full name or a removal before the analysis resumes", async () => {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <AnalysisPaused job={job} meta="Analyse de ta peau, routine V24" />
    </SafeAreaProvider>,
  );
  expect(screen.getByText("6 fiches sur 8, 2 à préciser")).toBeTruthy();
  const button = screen.getByRole("button", { name: "Reprendre l’analyse" });
  expect(button.props.accessibilityState.disabled).toBe(true);

  // The name as typed is not a precision.
  await fireEvent.changeText(screen.getByLabelText("Nom complet de crème Nivea"), "crème Nivea");
  await fireEvent.press(screen.getByRole("button", { name: "Retirer « truc du matin » de ta routine" }));
  expect(screen.getByText("Retiré de ta routine.")).toBeTruthy();
  expect(button.props.accessibilityState.disabled).toBe(true);

  await fireEvent.changeText(screen.getByLabelText("Nom complet de crème Nivea"), " Nivea Soft ");
  expect(button.props.accessibilityState.disabled).toBe(false);
  await fireEvent.press(button);
  expect(mockResume).toHaveBeenCalledWith({ "crème Nivea": "Nivea Soft", "truc du matin": null });
});
