import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

import type { Week } from "./routine";

type DraftState = { draft: Week | null; setDraft: Dispatch<SetStateAction<Week | null>> };

const DraftContext = createContext<DraftState>({ draft: null, setDraft: () => {} });

/**
 * The routine being edited, not yet saved: shared by the Routine tab and the add sheet,
 * and kept across tab switches. `null` means no pending change.
 */
export function RoutineDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Week | null>(null);
  return <DraftContext.Provider value={{ draft, setDraft }}>{children}</DraftContext.Provider>;
}

export const useDraftState = () => useContext(DraftContext);
