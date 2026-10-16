import { useQuery } from "@tanstack/react-query";

import type { RoutineVersion } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

/**
 * Every adopted version, with its tags, oldest first: the latest adopted is the routine
 * (`currentOf`). Trials stay out: one is adopted or abandoned right after its evaluation.
 */
// ponytail: all versions with their items in one read (~50 rows each); page the history
// if accounts ever keep hundreds of versions.
export function useRoutineVersions() {
  return useQuery({
    queryKey: queryKeys.versions,
    queryFn: async (): Promise<RoutineVersion[]> => {
      // The view assembles each week in the API's shape; only `number` needs its model name.
      const { data, error } = await supabase
        .from("routine_weeks")
        .select("version:number, created_at, adopted_at, days")
        .not("adopted_at", "is", null)
        .order("number");
      if (error) throw readError();
      return data as unknown as RoutineVersion[];
    },
  });
}
