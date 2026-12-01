import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import * as Linking from "expo-linking";

import i18n from "@/i18n";

/** Same as the remote Supabase project's minimum (supabase/config.toml does not reflect it). */
export const MIN_PASSWORD = 10;

// Supabase Auth messages are end-user English: the common ones get a French version.
export function authErrorMessage(error: unknown): string {
  if (isAuthRetryableFetchError(error)) return i18n.t("errors.offline");
  const messages = i18n.t("errors.auth", { returnObjects: true, minPassword: MIN_PASSWORD });
  // Thrown by the Turnstile widget itself (blocked script, timeout), before Supabase.
  if (error instanceof Error && error.message.startsWith("captcha")) return messages.captcha_failed;
  if (!isAuthError(error)) return i18n.t("errors.fallback");
  const known = error.code && Object.hasOwn(messages, error.code) ? messages[error.code as keyof typeof messages] : null;
  return known || error.message || i18n.t("errors.fallback");
}

/** Where the confirmation link brings the person back: this app, on web as on native. */
export function emailRedirectTo(): string {
  return Linking.createURL("/");
}

/** Where the link that confirms an anonymous session's e-mail comes back: the password step. */
export function linkRedirectTo(): string {
  return Linking.createURL("/link-account");
}
