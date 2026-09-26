import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { Store } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { toWeek, type Week } from "@/lib/routine";

import { useStore } from "./useStore";

/**
 * The latest routine as a full week, and `save` to store a new one (PUT /routine, all 7
 * days). While a save is in flight the week shown is the one being saved.
 */
export function useRoutineWeek() {
  const store = useStore();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    // One queue: quick taps are saved in order, each on top of the previous one.
    scope: { id: "routine" },
    mutationFn: (days: Week) => unwrap(api.PUT("/routine", { body: { days } })),
    onSuccess: (res, days) => {
      // Written into the cache first: if the refetch fails, the saved week still shows and
      // the next tap builds on it rather than on the stale version.
      if (res.version !== null) {
        const version = { version: res.version, created_at: new Date().toISOString(), days };
        queryClient.setQueryData<Store>(queryKeys.store, (s) =>
          s && { ...s, versions: [...(s.versions ?? []), version] },
        );
      }
      // Awaited, so the pending week stays on screen until the fresh store has arrived.
      return queryClient.invalidateQueries({ queryKey: queryKeys.store });
    },
  });
  const latest = store.data?.versions?.at(-1);
  const week = mutation.isPending && mutation.variables ? mutation.variables : toWeek(latest?.days);
  return { store, latest, week, save: mutation.mutate, error: mutation.error, reset: mutation.reset };
}
