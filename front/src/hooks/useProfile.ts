import { useQuery } from "@tanstack/react-query";

import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

export type Profile = { symptoms: string; profile: string };

/** The two free texts (RLS returns only this user's row); empty before the first save. */
export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from("profiles").select("symptoms, profile:about").maybeSingle();
      if (error) throw readError();
      return data ?? { symptoms: "", profile: "" };
    },
  });
}
