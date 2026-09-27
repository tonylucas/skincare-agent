import { useEffect } from "react";

import { settleDraft, sameWeek, toWeek } from "@/lib/routine";
import { useDraftState } from "@/lib/routineDraft";
import { currentOf } from "@/lib/versions";

import { useRoutineVersions } from "./useRoutineVersions";

/**
 * The unsaved draft against the routine (the latest adopted version). When the store changes under it
 * (an analysis renaming products, a save from another tab), the draft is settled: renames
 * carried over, dropped once equal. `stale` means another change it cannot follow.
 */
export function useRoutineDraft() {
  const versions = useRoutineVersions();
  const { draft, setDraft } = useDraftState();
  const current = currentOf(versions.data ?? []);
  const stored = toWeek(current?.days);

  // `current` keeps its identity until the data changes (React Query's structural sharing).
  useEffect(() => {
    setDraft((draft) => settleDraft(draft, toWeek(current?.days)));
  }, [current, setDraft]);

  const dirty = draft !== null && !sameWeek(draft.week, stored);
  const stale = dirty && !sameWeek(draft.base, stored);
  return { versions, current, stored, draft, setDraft, dirty, stale };
}
