import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import type { Language } from "@/api/types";

import enUS from "./en-US.json";
import fr from "./fr-FR.json";
import ptBR from "./pt-BR.json";

// One JSON file per language, French is the reference: every other file must have its keys.
// `Language` comes from the API: a language it accepts without its file here fails the
// typecheck, and so does a file for a language it does not accept.
export const resources = { "fr-FR": { translation: fr }, "en-US": { translation: enUS }, "pt-BR": { translation: ptBR } } satisfies Record<Language, { translation: typeof fr }>;

/** The languages the app speaks, in the order the picker shows them. */
export const LANGUAGES = Object.keys(resources) as Language[];

declare module "i18next" {
  interface CustomTypeOptions {
    // Typed keys: a call to t() with an unknown key fails `npm run typecheck`.
    resources: { translation: typeof fr };
  }
}

const i18n = createInstance();

i18n.use(initReactI18next).init({
  resources,
  lng: "fr-FR",
  fallbackLng: "fr-FR",
  // React already escapes what it renders.
  interpolation: { escapeValue: false },
});

export default i18n;
