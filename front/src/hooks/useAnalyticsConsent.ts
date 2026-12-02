import { useCallback, useSyncExternalStore } from "react";

import { consentStatus, setConsent } from "@/lib/analytics";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The visitor's analytics choice (null: analytics off), shared by the banner and « Compte ». */
export function useAnalyticsConsent() {
  const status = useSyncExternalStore(subscribe, consentStatus);
  const choose = useCallback((granted: boolean) => {
    setConsent(granted);
    listeners.forEach((listener) => listener());
  }, []);
  return { status, choose };
}
