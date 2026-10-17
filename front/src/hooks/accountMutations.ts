import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { ApiError, unwrap } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

/** Erases the account (cascade to every row), then signs out; the router guard does the rest. */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("delete_account");
      if (error) throw new ApiError("La suppression a échoué, le compte est intact. Réessaie plus tard.", 0);
      await supabase.auth.signOut();
    },
  });
}

/** PUT /account/birth-date, once: a 409 means an earlier try already stored it. */
export function useSetBirthDate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (birthDate: string) => {
      try {
        await unwrap(api.PUT("/account/birth-date", { body: { birth_date: birthDate } }));
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 409)) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.profile }),
  });
}
