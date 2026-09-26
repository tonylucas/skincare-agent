import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { Store } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { sameWeek, type Week } from "@/lib/routine";

import { useRoutineDraft } from "./useRoutineDraft";

/**
 * The routine shown for editing: the unsaved draft, or else the latest stored version.
 * `edit` only changes the draft; `save` stores it as a new version (PUT /routine, all 7
 * days) and `discard` drops it.
 */
export function useRoutineWeek() {
  const queryClient = useQueryClient();
  const { store, latest, stored, draft, setDraft, dirty, stale } = useRoutineDraft();
  const week = dirty ? draft!.week : stored;

  const mutation = useMutation({
    mutationFn: (days: Week) => unwrap(api.PUT("/routine", { body: { days } })),
    onSuccess: async (res, days) => {
      // Written into the cache first: if the refetch fails, the saved week still shows.
      if (res.version !== null) {
        const version = { version: res.version, created_at: new Date().toISOString(), days };
        queryClient.setQueryData<Store>(queryKeys.store, (s) =>
          s && { ...s, versions: [...(s.versions ?? []), version] },
        );
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.store });
      // Edits made while the save was in flight stay pending, on top of the saved week.
      setDraft((current) => (!current || current.week === days ? null : { base: days, week: current.week }));
    },
  });

  return {
    store,
    latest,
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
    save: () => {
      if (dirty && draft) mutation.mutate(draft.week);
    },
    saving: mutation.isPending,
    error: mutation.error,
  };
}
