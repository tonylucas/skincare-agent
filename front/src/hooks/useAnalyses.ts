import { useQuery, useQueryClient } from "@tanstack/react-query";

import type { StoredAnalysis } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

// Everything but the product sheets, the heavy part only the result screen shows. The
// `analysis_results` view has the result's parts as columns, in the API's shape.
const SUMMARY =
  "id, kind, routine_version, baseline_version, created_at, symptoms, profile, score, score_reason, level, headline, summary, " +
  "causes, new_causes, adjustments, improvements, before_score, verdict";
const WHOLE = `${SUMMARY}, routine_text, products`;

/** The account's analyses without their product sheets, newest first. */
export const analysesQuery = {
  queryKey: queryKeys.analyses,
  queryFn: async (): Promise<StoredAnalysis[]> => {
    const { data, error } = await supabase
      .from("analysis_results")
      .select(SUMMARY)
      .order("created_at", { ascending: false });
    if (error) throw readError();
    return data as unknown as StoredAnalysis[];
  },
};

export function useAnalyses() {
  return useQuery(analysesQuery);
}

/** One whole analysis. It never changes once stored, so it is never refetched. */
export function useAnalysis(id: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.analysis(id),
    queryFn: async (): Promise<StoredAnalysis | null> => {
      const { data, error } = await supabase.from("analysis_results").select(WHOLE).eq("id", id).maybeSingle();
      if (error) throw readError();
      return data as unknown as StoredAnalysis | null;
    },
    staleTime: Infinity,
    // The summary from the list shows at once; the product sheets follow.
    placeholderData: () => queryClient.getQueryData<StoredAnalysis[]>(queryKeys.analyses)?.find((a) => a.id === id),
  });
}
