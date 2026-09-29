import { router } from "expo-router";

import { Button } from "@/components/Button";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";

/** Shown instead of an analysis to a session without an account: the API would refuse it. */
export default function Join() {
  return (
    <Sheet title="Crée ton compte pour l’analyse" onClose={() => router.back()}>
      <Text tone="ink2">
        Tes produits et ton profil sont bien enregistrés. Pour les faire analyser, il ne te manque qu’un compte : un
        e-mail et un mot de passe, et tout ce que tu as saisi te suit.
      </Text>
      <Text variant="cap">
        Sans compte, tes données ne s’ouvrent que depuis cet appareil. Avec, tu les retrouves partout.
      </Text>
      <Button label="Créer mon compte" onPress={() => router.replace("/link-account")} />
      <Button variant="quiet" label="J’ai déjà un compte" onPress={() => router.replace("/sign-in")} />
      <Button variant="quiet" label="Plus tard" onPress={() => router.back()} />
    </Sheet>
  );
}
