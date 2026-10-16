import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

import type { Profile } from "./useProfile";

// PUT /context rewrites all three: a form that edits one passes the others through.
type ContextBody = Profile;

/**
 * PUT /context: what the user observes (chips and free text) and their skin profile. `consent` records the
 * health-data consent on the account first: the API refuses these texts without it.
 */
export function useSaveContext() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ consent, ...body }: ContextBody & { consent?: boolean }) => {
      if (consent) {
        const { error } = await supabase.auth.updateUser({
          data: { health_data_consent_at: new Date().toISOString() },
        });
        if (error) throw error;
      }
      return unwrap(api.PUT("/context", { body }));
    },
    // What was sent is what is stored: no reread needed.
    onSuccess: (_, { consent: _consent, ...saved }) => queryClient.setQueryData(queryKeys.profile, saved),
  });
}
