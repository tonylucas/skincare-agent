import { preferredLanguage } from "./language";

const LANGUAGES = ["fr-FR", "en-US", "pt-BR"];

test.each([
  [["en-GB"], "en-US"],
  [["fr-CA"], "fr-FR"],
  [["pt-PT"], "pt-BR"],
  [["de-DE", "fr-FR"], "fr-FR"],
  [["de-DE"], "en-US"],
  [[], "en-US"],
])("the device's %j opens the app in %s", (deviceTags, expected) => {
  expect(preferredLanguage(deviceTags, LANGUAGES, "en-US")).toBe(expected);
});
