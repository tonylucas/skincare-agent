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
  return (
    <Screen contentClassName="gap-5 pt-16">
      <Halo icon="info" />
      <Text variant="display">Réservé aux 18 ans et plus.</Text>
      <Text tone="ink2">
        L’app analyse ta peau et ta routine à partir de données de santé : elle est réservée aux personnes majeures.
      </Text>
      <Text variant="cap">{`Pour supprimer ton compte ou corriger ta date de naissance, écris à ${CONTACT}.`}</Text>
    </Screen>
  );
}
