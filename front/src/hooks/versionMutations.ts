import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";
import type { Week } from "@/lib/routine";

/**
 * PUT /routine as a trial: its version number, or null when it equals the routine. The
 * server abandons any trial left pending.
 */
export function useSaveTrial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (days: Week) => unwrap(api.PUT("/routine", { body: { days, trial: true } })),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ownedProducts }),
      ]),
  });
}

/** POST /routine/{n}/adopt: the version becomes the routine. */
export function useAdoptVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (number: number) =>
      unwrap(api.POST("/routine/{number}/adopt", { params: { path: { number } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
  });
}

/** DELETE /routine/{n}: the trial is abandoned; the others keep their number. */
export function useAbandonTrial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (number: number) => unwrap(api.DELETE("/routine/{number}", { params: { path: { number } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.versions }),
  });
}
