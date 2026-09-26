import { useQuery } from "@tanstack/react-query";

import type { RoutineVersion } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { versionFromRow, type VersionRow } from "@/lib/rows";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

/**
 * Every version with its tags, oldest first: the latest is the routine, the rest the
 * history (which shows a product count per version).
 */
// ponytail: all versions with their items in one read (~50 rows each); page the history
// if accounts ever keep hundreds of versions.
export function useRoutineVersions() {
  return useQuery({
    queryKey: queryKeys.versions,
    queryFn: async (): Promise<RoutineVersion[]> => {
      const { data, error } = await supabase
        .from("routine_versions")
        .select("number, created_at, routine_items(day, moment, position, name, active)")
        .order("number");
      if (error) throw readError();
      return (data as VersionRow[]).map(versionFromRow);
    },
  });
}
