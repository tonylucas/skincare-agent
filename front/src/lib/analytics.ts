// Native: no analytics yet. Its equivalent is posthog-react-native, if the app goes to the stores.
export type ConsentStatus = "granted" | "denied" | "pending";

export function startAnalytics() {}

export function consentStatus(): ConsentStatus | null {
  return null;
}

export function setConsent(_granted: boolean) {}

export function identifyAccount(_userId: string) {}
