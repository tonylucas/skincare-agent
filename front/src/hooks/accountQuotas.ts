import { useQuery } from "@tanstack/react-query";

import { ApiError } from "@/api/errors";
import { queryKeys } from "@/lib/queryKeys";
import { supabase } from "@/lib/supabase";

export type QuotaKind = "analyses" | "chat_messages";
export type Quota = { remaining: number; limit: number; credits: number };
export type Quotas = Record<QuotaKind, Quota>;

const KINDS: QuotaKind[] = ["analyses", "chat_messages"];

/** Today's remaining quota and offered credits per kind, read straight from Supabase (RLS). */
export function useAccountQuotas() {
  return useQuery({
    queryKey: queryKeys.quotas,
    // Analyses and chat spend quota elsewhere: refetch every time the page opens.
    staleTime: 0,
    queryFn: async (): Promise<Quotas> => {
      const [limits, usage, credits] = await Promise.all([
        supabase.from("quota_limits").select("kind, per_user"),
        // "today" is resolved by Postgres, the same clock as consume_quota's current_date.
        supabase.from("quota_usage").select("analyses, chat_messages").eq("day", "today").maybeSingle(),
        supabase.from("quota_credits").select("kind, remaining"),
      ]);
      if (limits.error || usage.error || credits.error) {
        throw new ApiError("Tes quotas n'ont pas pu être chargés. Réessaie.", 0);
      }
      const quotas = {} as Quotas;
      for (const kind of KINDS) {
        const limit = limits.data.find((row) => row.kind === kind)?.per_user ?? 0;
        const used = usage.data?.[kind] ?? 0;
        quotas[kind] = {
          limit,
          remaining: Math.max(0, limit - used),
          credits: credits.data.filter((row) => row.kind === kind).reduce((sum, row) => sum + row.remaining, 0),
        };
      }
      return quotas;
    },
  });
}
