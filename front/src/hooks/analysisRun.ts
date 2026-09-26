import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import type { Analysis, Store } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";

export type AnalysisKind = "symptoms" | "review";

/** One key for every run, so a second one is never started while the first is going. */
export const ANALYSIS_KEY = ["analysis"] as const;

/** The kind of the run in flight, anywhere in the app, or null. */
export function usePendingAnalysis(): AnalysisKind | null {
  const pending = useMutationState({
    filters: { mutationKey: ANALYSIS_KEY, status: "pending" },
    select: (mutation) => mutation.state.variables as AnalysisKind,
  });
  return pending[0] ?? null;
}

/** POST /analyses: a blocking 20-60 s call that spends one credit. Never retried silently. */
export function useRunAnalysis() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ANALYSIS_KEY,
    mutationFn: (kind: AnalysisKind) =>
      unwrap(api.POST("/analyses", { body: { kind } })),
    // Hook-level: runs even if the screen was left meanwhile ("Continuer en arrière-plan").
    onSuccess: (analysis: Analysis) => {
      // Appended at once so the result view finds it before the refetch lands.
      queryClient.setQueryData<Store>(queryKeys.store, (store) =>
        store
          ? { ...store, analyses: [...(store.analyses ?? []), analysis] }
          : store,
      );
      return queryClient.invalidateQueries({ queryKey: queryKeys.store });
    },
    // A dropped connection may hide a run that did finish and save: reread the store.
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.store }),
  });
}
