import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";
import * as Linking from "expo-linking";

/** Same as the remote Supabase project's minimum (supabase/config.toml does not reflect it). */
export const MIN_PASSWORD = 10;

// Supabase Auth messages are end-user English: the common ones get a French version.
const MESSAGES: Record<string, string> = {
  invalid_credentials: "E-mail ou mot de passe incorrect.",
  email_not_confirmed: "Confirme d’abord ton adresse e-mail.",
  user_already_exists: "Un compte existe déjà avec cette adresse.",
  email_exists: "Un compte existe déjà avec cette adresse.",
  weak_password: `Mot de passe trop faible : ${MIN_PASSWORD} caractères minimum.`,
  email_address_invalid: "Cette adresse e-mail n’est pas valide.",
  validation_failed: "Vérifie l’e-mail et le mot de passe.",
  over_email_send_rate_limit: "Trop d’e-mails envoyés. Réessaie dans quelques minutes.",
  over_request_rate_limit: "Trop de tentatives. Réessaie dans quelques minutes.",
  signup_disabled: "Les inscriptions sont fermées pour le moment.",
  captcha_failed: "La vérification anti-robot a échoué. Réessaie.",
};
const OFFLINE = "Connexion impossible. Vérifie ton réseau et réessaie.";
const FALLBACK = "Une erreur est survenue. Réessaie dans un instant.";

export function authErrorMessage(error: unknown): string {
  if (isAuthRetryableFetchError(error)) return OFFLINE;
  // Thrown by the Turnstile widget itself (blocked script, timeout), before Supabase.
  if (error instanceof Error && error.message.startsWith("captcha")) return MESSAGES.captcha_failed;
  if (!isAuthError(error)) return FALLBACK;
  return (error.code && MESSAGES[error.code]) || error.message || FALLBACK;
}

/** Where the confirmation link brings the person back: this app, on web as on native. */
export function emailRedirectTo(): string {
  return Linking.createURL("/");
}

/** Where the link that confirms an anonymous session's e-mail comes back: the password step. */
export function linkRedirectTo(): string {
  return Linking.createURL("/link-account");
}
