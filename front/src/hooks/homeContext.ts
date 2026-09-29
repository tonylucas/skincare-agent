import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

type ContextBody = { symptoms: string; profile: string };

/**
 * PUT /context: what the user observes and their skin profile. `consent` records the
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
    onSuccess: (_, { symptoms, profile }) => queryClient.setQueryData(queryKeys.profile, { symptoms, profile }),
  });
}
