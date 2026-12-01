import { render, screen } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import type { AnalysisJob } from "@/api/types";

import { AnalysisOffTopic } from "./AnalysisOffTopic";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));

const refused: AnalysisJob = {
  id: "job-1",
  kind: "symptoms",
  status: "failed",
  routine_version: 3,
  error: "Ce que tu as décrit ne parle pas de ta peau ni de ta routine.",
  refusal: "off_topic",
  refunded_at: null,
  analysis_id: null,
  created_at: "2026-12-01T09:58:00Z",
  started_at: "2026-12-01T09:58:00Z",
  finished_at: "2026-12-01T10:00:00Z",
  stage: 1,
  products_done: 3,
  products_total: 3,
  pending_products: [],
  renames_left: 2,
};

test("the refusal says why, what to describe instead, and that the credit is spent", async () => {
  await render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <AnalysisOffTopic job={refused} />
    </SafeAreaProvider>,
  );
  expect(screen.getByText("Je ne peux analyser que ta peau.")).toBeTruthy();
  expect(
    screen.getByText(
      /ne parle pas de ta peau.*Cette analyse a été décomptée\./s,
    ),
  ).toBeTruthy();
  expect(screen.getByText("Modifier mes symptômes")).toBeTruthy();
});
