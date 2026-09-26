import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { Store } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { sameWeek, toWeek, type Week } from "@/lib/routine";
import { useDraftState } from "@/lib/routineDraft";

import { useStore } from "./useStore";

/**
 * The routine shown for editing: the unsaved draft, or else the latest stored version.
 * `edit` only changes the draft; `save` stores it as a new version (PUT /routine, all 7
 * days) and `discard` drops it.
 */
export function useRoutineWeek() {
  const store = useStore();
  const queryClient = useQueryClient();
  const { draft, setDraft } = useDraftState();
  const latest = store.data?.versions?.at(-1);
  const stored = toWeek(latest?.days);
  // Compared to the version as it is now: a rename on that same version leaves no draft.
  const dirty = draft !== null && !sameWeek(draft, stored);
  const week = dirty ? draft : stored;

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
      // Edits made while the save was in flight stay pending.
      setDraft((current) => (current === days ? null : current));
    },
  });

  return {
    store,
    latest,
    week,
    dirty,
    // An edit back to the stored week leaves no draft, so later versions show through.
    edit: (next: Week) => setDraft(sameWeek(next, stored) ? null : next),
    discard: () => {
      mutation.reset();
      setDraft(null);
    },
    save: () => {
      if (dirty && draft) mutation.mutate(draft);
    },
    saving: mutation.isPending,
    error: mutation.error,
  };
}
