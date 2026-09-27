import { useQuery } from "@tanstack/react-query";

import type { RoutineVersion } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { versionFromRow, type VersionRow } from "@/lib/rows";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

/**
 * Every version that was not deleted, with its tags, oldest first: the latest adopted is
 * the routine (`currentOf`), the never adopted ones are trials.
 */
// ponytail: all versions with their items in one read (~50 rows each); page the history
// if accounts ever keep hundreds of versions.
export function useRoutineVersions() {
  return useQuery({
    queryKey: queryKeys.versions,
    queryFn: async (): Promise<RoutineVersion[]> => {
      const { data, error } = await supabase
        .from("routine_versions")
        .select("number, created_at, adopted_at, routine_items(day, moment, position, name, active)")
        .is("deleted_at", null)
        .order("number");
      if (error) throw readError();
      return (data as VersionRow[]).map(versionFromRow);
    },
  });
}
