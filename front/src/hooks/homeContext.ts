import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";

/** PUT /context: what the user observes and their skin profile. */
export function useSaveContext() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { symptoms: string; profile: string }) =>
      unwrap(api.PUT("/context", { body })),
    // What was sent is what is stored: no reread needed.
    onSuccess: (_, body) => queryClient.setQueryData(queryKeys.profile, body),
  });
}
