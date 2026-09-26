import { useQuery } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import type { Store } from "@/api/types";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

const EMPTY_STORE: Store = { versions: [], analyses: [], conversations: [], symptoms: "", profile: "" };

/** The account's whole store, read straight from Supabase (RLS returns only this user's row). */
export function useStore() {
  return useQuery({
    queryKey: queryKeys.store,
    queryFn: async (): Promise<Store> => {
      const { data, error } = await supabase.from("stores").select("data").maybeSingle();
      if (error) throw new ApiError("Tes données n'ont pas pu être chargées. Réessaie.", 0);
      // stores.data is written by model_dump(mode="json"): same shape as the API's Store.
      return (data?.data as unknown as Store | undefined) ?? EMPTY_STORE;
    },
  });
}
