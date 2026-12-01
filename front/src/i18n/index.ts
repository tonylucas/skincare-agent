import { createInstance } from "i18next";
import { initReactI18next } from "react-i18next";

import fr from "./fr.json";

// One JSON file per language, French is the reference: every other file must have its keys.
export const resources = { fr: { translation: fr } } as const;

declare module "i18next" {
  interface CustomTypeOptions {
    // Typed keys: a call to t() with an unknown key fails `npm run typecheck`.
    resources: { translation: typeof fr };
  }
}

const i18n = createInstance();

i18n.use(initReactI18next).init({
  resources,
  lng: "fr",
  fallbackLng: "fr",
  // React already escapes what it renders.
  interpolation: { escapeValue: false },
});

export default i18n;
