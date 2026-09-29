import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";

import { Turnstile } from "@/components/captcha/Turnstile";
import type { TurnstileHandle } from "@/components/captcha/types";

import { env } from "./env";

type Solve = () => Promise<string | undefined>;
type Waiter = { resolve: (token: string) => void; reject: (error: Error) => void };

// A blocked or silent widget must not keep the app on a blank screen.
export const CAPTCHA_TIMEOUT = 20_000;

const CaptchaContext = createContext<Solve>(async () => undefined);

/**
 * Cloudflare Turnstile tokens for Supabase Auth's bot protection (signInAnonymously,
 * signInWithPassword, resend). Without EXPO_PUBLIC_TURNSTILE_SITE_KEY (local stack) every
 * token is undefined and Supabase asks for none.
 */
export function CaptchaProvider({ children, siteKey = env.turnstileSiteKey }: { children: ReactNode; siteKey?: string }) {
  const widget = useRef<TurnstileHandle>(null);
  // One token per call, in order: a token is single-use, so concurrent calls queue.
  const queue = useRef<Waiter[]>([]);

  const settle = useCallback((done: (waiter: Waiter) => void) => {
    const waiter = queue.current.shift();
    if (waiter) done(waiter);
    if (queue.current.length) widget.current?.run();
  }, []);

  const solve = useCallback<Solve>(() => {
    if (!siteKey) return Promise.resolve(undefined);
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = queue.current.indexOf(waiter);
        if (i >= 0) queue.current.splice(i, 1);
        reject(new Error("captcha timeout"));
      }, CAPTCHA_TIMEOUT);
      const waiter: Waiter = {
        resolve: (token) => (clearTimeout(timer), resolve(token)),
        reject: (error) => (clearTimeout(timer), reject(error)),
      };
      queue.current.push(waiter);
      if (queue.current.length === 1) widget.current?.run();
    });
  }, [siteKey]);

  return (
    <CaptchaContext.Provider value={solve}>
      {children}
      {siteKey ? (
        <Turnstile
          ref={widget}
          siteKey={siteKey}
          onToken={(token) => settle((w) => w.resolve(token))}
          onError={(code) => settle((w) => w.reject(new Error(`captcha ${code}`)))}
        />
      ) : null}
    </CaptchaContext.Provider>
  );
}

/** A fresh token for the next auth call, undefined when bot protection is off. */
export function useCaptcha(): Solve {
  return useContext(CaptchaContext);
}
