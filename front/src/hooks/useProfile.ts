import { useQuery } from "@tanstack/react-query";

import { isMinor } from "@/lib/birthDate";
import type { Concern } from "@/lib/concerns";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import { readError } from "./readError";

export type Profile = {
  concerns: Concern[];
  symptoms: string;
  profile: string;
  /** "1990-05-17", declared once; null until then. */
  birth_date?: string | null;
};

/** The checked concerns and the two free texts (RLS returns only this user's row); empty before the first save. */
export function useProfile() {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: async (): Promise<Profile> => {
      const { data, error } = await supabase.from("profiles").select("concerns, symptoms, profile:about, birth_date").maybeSingle();
      if (error) throw readError();
      // The table's check holds the same keys as Concern.
      return data ? { ...data, concerns: data.concerns as Concern[] } : { concerns: [], symptoms: "", profile: "", birth_date: null };
    },
  });
}

/** Under 18 by the declared birth date: the app shows MinorScreen and nothing else. */
export function useIsMinor() {
  return isMinor(useProfile().data?.birth_date);
}
