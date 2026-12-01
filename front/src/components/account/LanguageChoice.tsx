import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Chip } from "@/components/Chip";
import { ErrorText } from "@/components/ErrorText";
import { useSetLanguage } from "@/hooks/accountMutations";
import i18n, { LANGUAGES } from "@/i18n";

/** The app's language, kept on the account: the analyses, the chat and the e-mails follow it. */
export function LanguageChoice() {
  const { t } = useTranslation();
  const setLanguage = useSetLanguage();
  return (
    <>
      <View accessibilityRole="radiogroup" accessibilityLabel={t("account.language.title")} className="flex-row flex-wrap gap-2 px-4 py-3">
        {LANGUAGES.map((language) => (
          <Chip
            key={language}
            role="radio"
            // Each language in its own words, whatever the app speaks now.
            label={i18n.getFixedT(language)("language.name")}
            selected={(setLanguage.isPending ? setLanguage.variables : i18n.language) === language}
            onPress={() => setLanguage.mutate(language)}
          />
        ))}
      </View>
      <ErrorText error={setLanguage.error} />
    </>
  );
}
