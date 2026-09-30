import type { Session, User } from "@supabase/supabase-js";

import { api } from "@/api/client";
import { unwrap } from "@/api/errors";
import { queryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";

/**
 * After signing in from an anonymous session: what it entered joins the account (POST
 * /account/take-over: products always, routine and profile only where the account has
 * none). Never blocks the sign-in: at worst those entries are lost, as before.
 */
export async function takeOver(guest: Session, user: User): Promise<void> {
  try {
    // Its consent comes along: the profile it holds was entered under it, by the same person.
    const consent = guest.user.user_metadata?.health_data_consent_at;
    if (consent && !user.user_metadata?.health_data_consent_at) {
      const { error } = await supabase.auth.updateUser({ data: { health_data_consent_at: consent } });
      if (error) throw error;
    }
    await unwrap(api.POST("/account/take-over", { body: { guest_token: guest.access_token } }));
    // The account's screens loaded before the merge landed.
    await queryClient.invalidateQueries();
  } catch (error) {
    console.warn("Reprise de la session sans compte impossible.", error);
  }
}
