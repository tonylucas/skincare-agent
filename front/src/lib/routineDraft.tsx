import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

import type { Draft } from "./routine";

type DraftState = { draft: Draft | null; setDraft: Dispatch<SetStateAction<Draft | null>> };

const DraftContext = createContext<DraftState>({ draft: null, setDraft: () => {} });

/**
 * The routine being edited, not yet saved: shared by the Routine tab and the add sheet,
 * and kept across tab switches. `null` means no pending change.
 */
export function RoutineDraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  return <DraftContext.Provider value={{ draft, setDraft }}>{children}</DraftContext.Provider>;
}

export const useDraftState = () => useContext(DraftContext);
