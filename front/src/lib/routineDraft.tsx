import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

import type { Draft, Week } from "./routine";

/** A trial being edited: a new one (`replaces` null) or a saved, unevaluated one. */
export type TrialDraft = { replaces: number | null; week: Week };

type DraftState = {
  draft: Draft | null;
  setDraft: Dispatch<SetStateAction<Draft | null>>;
  trial: TrialDraft | null;
  setTrial: Dispatch<SetStateAction<TrialDraft | null>>;
};

const DraftContext = createContext<DraftState>({
  draft: null,
  setDraft: () => {},
  trial: null,
  setTrial: () => {},
});

/**
 * The routine being edited, not yet saved: shared by the Routine tab and the add sheet,
 * and kept across tab switches. `null` means no pending change. The trial being edited
 * lives beside it, so a trial never touches the routine's draft.
 */
export function RoutineDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [trial, setTrial] = useState<TrialDraft | null>(null);
  return <DraftContext.Provider value={{ draft, setDraft, trial, setTrial }}>{children}</DraftContext.Provider>;
}

export const useDraftState = () => useContext(DraftContext);
