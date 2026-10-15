import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import "react-native-gesture-handler/jestSetup";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { useUndo } from "@/components/UndoToast";
import { addItem, setActive, toWeek, type Scope, type Week } from "@/lib/routine";

import { DayScope } from "./DayScope";
import { RoutineEditor } from "./RoutineEditor";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
// Reanimated needs native worklets: the grid becomes a plain list.
jest.mock("react-native-sortables", () => ({
  __esModule: true,
  default: {
    Grid: ({ data, renderItem }: { data: unknown[]; renderItem: (p: { item: unknown; index: number }) => unknown }) =>
      data.map((item, index) => {
        const { createElement, Fragment } = jest.requireActual("react");
        return createElement(Fragment, { key: index }, renderItem({ item, index }));
      }),
    Handle: ({ children }: { children: unknown }) => children,
  },
}));

// Rétinol skipped on Tuesday, a mask on Sunday only.
function mockupWeek(): Week {
  let week = addItem(toWeek({}), "evening", "Rétinol 0,2 %", "all");
  week = setActive(week, "evening", "Rétinol 0,2 %", false, "tuesday");
  return addItem(week, "evening", "Masque à l’argile", "sunday");
}

function Harness() {
  const [week, setWeek] = useState(mockupWeek);
  const [choice, setChoice] = useState<Scope>("all");
  const undo = useUndo(week, setWeek);
  const day = choice === "all" ? null : { day: choice, name: choice === "tuesday" ? "mardi" : choice };
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <DayScope value={choice} onChange={setChoice} week={week} />
      <RoutineEditor week={week} edit={undo.edit} day={day} saved={week} />
      {undo.toast}
    </SafeAreaProvider>
  );
}

it("picks a day from the sheet, skips a product there and undoes it", async () => {
  jest.useFakeTimers();
  await render(<Harness />);
  expect(screen.getByText(/Exceptions le/)).toHaveTextContent("Exceptions le mardi et le dimanche");

  await fireEvent.press(screen.getByLabelText("Jour affiché : chaque jour. Changer de jour"));
  await fireEvent.press(screen.getByLabelText("Mardi, a des exceptions : Soir : sans Rétinol 0,2 %"));
  expect(screen.getByLabelText("Jour affiché : mardi. Changer de jour")).toBeTruthy();
  expect(screen.getByText("Sauté")).toBeTruthy();

  await fireEvent.press(screen.getByLabelText("Rétinol 0,2 %, sauté le mardi. Toucher pour le remettre"));
  expect(screen.queryByText("Sauté")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Annuler : Rétinol 0,2 % remis le mardi"));
  expect(screen.getByText("Sauté")).toBeTruthy();

  await fireEvent.press(screen.getByLabelText("Revenir à chaque jour"));
  expect(screen.getByLabelText("Jour affiché : chaque jour. Changer de jour")).toBeTruthy();
  act(() => jest.runOnlyPendingTimers());
});
