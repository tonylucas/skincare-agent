import { useTranslation } from "react-i18next";

import { Halo } from "@/components/Halo";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import { CONTACT } from "@/components/account/legalTexts";

/**
 * Everything the app offers starts from an analysis, reserved to adults: under 18 by the
 * declared birth date, this screen replaces the whole app, with nothing to tap. Display
 * only: the API refuses analysis, chat and health data on its own (docs/GUARDRAILS.md).
 */
export function MinorScreen() {
  const { t } = useTranslation();
  return (
    <Screen contentClassName="gap-5 pt-16">
      <Halo icon="info" />
      <Text variant="display">{t("account.minor.title")}</Text>
      <Text tone="ink2">{t("account.minor.body")}</Text>
      <Text variant="cap">{t("account.minor.contact", { contact: CONTACT })}</Text>
    </Screen>
  );
}
