import { useMutation, useQueryClient } from "@tanstack/react-query";

import { api } from "@/api/client";
import { ApiError, unwrap } from "@/api/errors";
import type { Language } from "@/api/types";
import i18n from "@/i18n";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

/** Erases the account (cascade to every row), then signs out; the router guard does the rest. */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("delete_account");
      if (error) throw new ApiError(i18n.t("errors.deleteAccountFailed"), 0);
      await supabase.auth.signOut();
    },
  });
}

/** PUT /account/birth-date, once. */
export function useSetBirthDate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (birthDate: string) => {
      await unwrap(api.PUT("/account/birth-date", { body: { birth_date: birthDate } }));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.profile }),
  });
}

/** PUT /account/language, then a refreshed session: its metadata carries the language. */
export function useSetLanguage() {
  return useMutation({
    mutationFn: async (language: Language) => {
      await unwrap(api.PUT("/account/language", { body: { language } }));
      // The refreshed session reaches SessionProvider, which switches the app's language.
      await supabase.auth.refreshSession();
    },
  });
}
