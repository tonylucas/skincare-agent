import { getLocales } from "expo-localization";

import type { Language } from "@/api/types";

import { LANGUAGES } from ".";

/** When the device speaks none of the app's languages. */
export const FALLBACK_LANGUAGE: Language = "en-US";

/**
 * The first of the device's languages the app speaks, compared on the language alone:
 * en-GB finds en-US, fr-CA finds fr, pt-PT finds pt-BR. No table: a language added later
 * catches its regional variants by itself.
 */
export function preferredLanguage<L extends string>(deviceTags: readonly string[], languages: readonly L[], fallback: L): L {
  const base = (tag: string) => tag.split("-")[0].toLowerCase();
  for (const tag of deviceTags) {
    const match = languages.find((language) => base(language) === base(tag));
    if (match) return match;
  }
  return fallback;
}

/** The device's language, for a new session. */
export function deviceLanguage(): Language {
  return preferredLanguage(getLocales().map((locale) => locale.languageTag), LANGUAGES, FALLBACK_LANGUAGE);
}

/**
 * The account's language from its auth metadata, as the API reads it: accounts older than
 * the choice, or metadata written by hand, read as French.
 */
export function accountLanguage(metadata: Record<string, unknown> | undefined): Language {
  const value = metadata?.language;
  return LANGUAGES.find((language) => language === value) ?? "fr-FR";
}
