import type { Session } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import i18n from "@/i18n";
import { accountLanguage, deviceLanguage } from "@/i18n/language";

import { useCaptcha } from "./captcha";
import { supabase } from "./supabase";

type SessionState = { session: Session | null; loading: boolean };

const SessionContext = createContext<SessionState>({ session: null, loading: true });

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const captcha = useCaptcha();
  const [state, setState] = useState<SessionState>({ session: null, loading: true });
  const userId = useRef<string | undefined>(undefined);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Another account must never see the previous one's cached data.
      if (session?.user.id !== userId.current) queryClient.clear();
      userId.current = session?.user.id;
      // No account yet: an anonymous one, so the app opens straight on Ma peau. Should it
      // fail (turned off on the project, offline), the sign-in screen shows instead.
      if (!session && (event === "INITIAL_SESSION" || event === "SIGNED_OUT")) {
        setState({ session: null, loading: true });
        // Deferred: an auth call awaited inside this callback deadlocks supabase-js.
        setTimeout(async () => {
          try {
            // The device's language from the first session: the e-mails read it before any
            // choice on the Compte screen.
            const { error } = await supabase.auth.signInAnonymously({
              options: { captchaToken: await captcha(), data: { language: deviceLanguage() } },
            });
            if (error) throw error;
          } catch {
            setState({ session: null, loading: false });
          }
        });
        return;
      }
      // The app speaks the account's language; signed out, the device's.
      i18n.changeLanguage(session ? accountLanguage(session.user.user_metadata) : deviceLanguage());
      setState({ session, loading: false });
    });
    return () => data.subscription.unsubscribe();
  }, [queryClient, captcha]);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}

/** Whether the health-data consent (GDPR art. 9) is on the account, as the API checks it. */
export function useHealthConsent(): boolean {
  return !!useSession().session?.user.user_metadata?.health_data_consent_at;
}
