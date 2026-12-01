import { useQuery } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import i18n from "@/i18n";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

export type QuotaKind = "analyses" | "chat_messages";
export type Quota = { remaining: number; limit: number; credits: number };
export type Quotas = Record<QuotaKind, Quota>;

const KINDS: QuotaKind[] = ["analyses", "chat_messages"];

/** Today's remaining quota and offered credits per kind, from the `quotas_today` view (RLS). */
/** `enabled` false for an anonymous session: it has no quota to spend. */
export function useAccountQuotas(enabled = true) {
  return useQuery({
    queryKey: queryKeys.quotas,
    enabled,
    // Analyses and chat spend quota elsewhere: refetch every time the page opens.
    staleTime: 0,
    queryFn: async (): Promise<Quotas> => {
      // The view counts on the server's day, the same clock as consume_quota.
      const { data, error } = await supabase.from("quotas_today").select("kind, per_day, remaining, credits");
      if (error) throw new ApiError(i18n.t("errors.quotasLoadFailed"), 0);
      const quotas = {} as Quotas;
      for (const kind of KINDS) {
        const row = data.find((r) => r.kind === kind);
        quotas[kind] = {
          limit: row?.per_day ?? 0,
          remaining: row?.remaining ?? 0,
          credits: row?.credits ?? 0,
        };
      }
      return quotas;
    },
  });
}
