import { useMutation } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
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
