import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { RoutineVersion } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { sameWeek, type Week } from "@/lib/routine";

import { useRoutineDraft } from "./useRoutineDraft";

/**
 * The routine shown for editing: the unsaved draft, or else the stored routine.
 * `edit` only changes the draft; `save` stores it as a new version (PUT /routine, all 7
 * days) and `discard` drops it.
 */
export function useRoutineWeek() {
  const queryClient = useQueryClient();
  const { versions, current, stored, draft, setDraft, dirty, stale } = useRoutineDraft();
  const week = dirty ? draft!.week : stored;

  const mutation = useMutation({
    // `based_on`: the routine this tab shows; a newer one saved elsewhere refuses the save.
    mutationFn: (days: Week) =>
      unwrap(api.PUT("/routine", { body: { days, trial: false, based_on: current?.version ?? null } })),
    // Refused as stale: the reread shows the newer routine, and the draft settles onto it.
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
    onSuccess: async (res, days) => {
      // Written into the cache first: if the refetch fails, the saved week still shows.
      if (res.version !== null) {
        const now = new Date().toISOString();
        const version = { version: res.version, created_at: now, adopted_at: now, days };
        queryClient.setQueryData<RoutineVersion[]>(queryKeys.versions, (v) => v && [...v, version]);
      }
      // A saved version enters its products into Mes produits.
      void queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts });
      await queryClient.invalidateQueries({ queryKey: queryKeys.versions });
      // Edits made while the save was in flight stay pending, on top of the saved week.
      setDraft((current) => (!current || current.week === days ? null : { base: days, week: current.week }));
    },
  });

  return {
    versions,
    current,
    stored,
    week,
    dirty,
    stale,
    // An edit back to the stored week leaves no draft, so later versions show through.
    // The last save error belongs to that attempt, not to the next edits.
    edit: (next: Week) => {
      if (mutation.isError) mutation.reset();
      setDraft(sameWeek(next, stored) ? null : { base: draft?.base ?? stored, week: next });
    },
    discard: () => {
      mutation.reset();
      setDraft(null);
    },
    /** `onSaved` gets the new version number, and the week it replaced. */
    save: (onSaved?: (version: number, before: Week) => void) => {
      if (!dirty || !draft) return;
      const before = stored;
      mutation.mutate(draft.week, {
        onSuccess: (res) => {
          if (res.version !== null) onSaved?.(res.version, before);
        },
      });
    },
    saving: mutation.isPending,
    error: mutation.error,
  };
}
