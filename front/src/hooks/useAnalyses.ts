import { useQuery, useQueryClient } from "@tanstack/react-query";

import type { StoredAnalysis } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { analysisFromRow } from "@/lib/rows";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

// Everything but the product sheets, the heavy part only the result screen shows.
const SUMMARY = [
  "id, kind, routine_version, baseline_version, created_at, symptoms, score, level, headline, summary",
  "causes:result->causes, cause_reviews:result->cause_reviews",
  "new_causes:result->new_causes, adjustments:result->adjustments",
].join(", ");

/** The account's analyses without their product sheets, newest first. */
export function useAnalyses() {
  return useQuery({
    queryKey: queryKeys.analyses,
    queryFn: async (): Promise<StoredAnalysis[]> => {
      const { data, error } = await supabase.from("analyses").select(SUMMARY).order("created_at", { ascending: false });
      if (error) throw readError();
      return (data as unknown as Record<string, unknown>[]).map(analysisFromRow);
    },
  });
}

/** One whole analysis. It never changes once stored, so it is never refetched. */
export function useAnalysis(id: string) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.analysis(id),
    queryFn: async (): Promise<StoredAnalysis | null> => {
      const { data, error } = await supabase.from("analyses").select("*").eq("id", id).maybeSingle();
      if (error) throw readError();
      return data ? analysisFromRow(data) : null;
    },
    staleTime: Infinity,
    // The summary from the list shows at once; the product sheets follow.
    placeholderData: () => queryClient.getQueryData<StoredAnalysis[]>(queryKeys.analyses)?.find((a) => a.id === id),
  });
}
