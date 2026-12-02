import { posthog } from "posthog-js";

import { env } from "./env";

export type ConsentStatus = "granted" | "denied" | "pending";

let started = false;

/**
 * PostHog (EU): which screens a visitor goes through and a replay of the session, only
 * once they said yes. Nothing written is sent: every text and field is masked in the
 * replay, and clicks are not autocaptured (a chip's label can be a symptom). Without
 * EXPO_PUBLIC_POSTHOG_KEY (local stack, tests) nothing starts.
 */
export function startAnalytics() {
  if (!env.posthogKey || started) return;
  started = true;
  posthog.init(env.posthogKey, {
    api_host: "https://eu.i.posthog.com",
    // Nothing captured nor stored before consent; PostHog keeps the choice itself.
    opt_out_capturing_by_default: true,
    opt_out_persistence_by_default: true,
    person_profiles: "identified_only",
    // The steps of the funnel are the screens (expo-router changes the history).
    capture_pageview: "history_change",
    autocapture: false,
    rageclick: false,
    capture_dead_clicks: false,
    capture_heatmaps: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_surveys: true,
    // An email confirmation link carries the session in the hash (#access_token=…).
    disable_capture_url_hashes: true,
    enable_recording_console_log: false,
    session_recording: { maskAllInputs: true, maskTextSelector: "*" },
  });
}

/** Null when analytics are off (no key): nothing to ask. */
export function consentStatus(): ConsentStatus | null {
  return started ? posthog.get_explicit_consent_status() : null;
}

export function setConsent(granted: boolean) {
  if (!started) return;
  if (granted) {
    posthog.opt_in_capturing();
    posthog.startSessionRecording();
  } else {
    posthog.opt_out_capturing();
    posthog.stopSessionRecording();
  }
}

/** The Supabase account id (pseudonymous, never the email): links a replay to its rows. */
export function identifyAccount(userId: string) {
  if (consentStatus() === "granted") posthog.identify(userId);
}
