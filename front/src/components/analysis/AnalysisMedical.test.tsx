import { render, screen } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import type { AnalysisJob } from "@/api/types";

import { AnalysisMedical } from "./AnalysisMedical";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));

const refused: AnalysisJob = {
  id: "job-1",
  kind: "symptoms",
  status: "failed",
  routine_version: 3,
  error: "Tu décris un grain de beauté qui a changé de forme.",
  refusal: "medical_sign",
  refunded_at: "2026-11-17T10:00:00Z",
  analysis_id: null,
  created_at: "2026-11-17T09:58:00Z",
  started_at: "2026-11-17T09:58:00Z",
  finished_at: "2026-11-17T10:00:00Z",
  stage: 1,
  products_done: 3,
  products_total: 3,
  pending_products: [],
  renames_left: 2,
};

const show = (job: AnalysisJob) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <AnalysisMedical job={job} />
    </SafeAreaProvider>,
  );

test("the refusal repeats what was described and says the credit came back only when it did", async () => {
  await show(refused);
  expect(screen.getByText(/Tu décris un grain de beauté/)).toBeTruthy();
  expect(screen.getByText("Cette analyse ne t’a pas été décomptée.")).toBeTruthy();

  // The fourth refund of the day is refused: the screen must not claim otherwise.
  await show({ ...refused, refunded_at: null });
  expect(screen.queryByText("Cette analyse ne t’a pas été décomptée.")).toBeNull();
});
