import { useEffect } from "react";

import { settleDraft, sameWeek, toWeek } from "@/lib/routine";
import { useDraftState } from "@/lib/routineDraft";

import { useStore } from "./useStore";

/**
 * The unsaved draft against the latest stored version. When the store changes under it
 * (an analysis replaying renames, a save from another tab), the draft is settled: renames
 * carried over, dropped once equal. `stale` means another change it cannot follow.
 */
export function useRoutineDraft() {
  const store = useStore();
  const { draft, setDraft } = useDraftState();
  const latest = store.data?.versions?.at(-1);
  const stored = toWeek(latest?.days);

  // `latest` keeps its identity until the data changes (React Query's structural sharing).
  useEffect(() => {
    setDraft((current) => settleDraft(current, toWeek(latest?.days)));
  }, [latest, setDraft]);

  const dirty = draft !== null && !sameWeek(draft.week, stored);
  const stale = dirty && !sameWeek(draft.base, stored);
  return { store, latest, stored, draft, setDraft, dirty, stale };
}
