import { router } from "expo-router";

import { Button } from "@/components/Button";
import { Header } from "@/components/Header";
import { HomeEmpty } from "@/components/home/HomeEmpty";
import { Screen } from "@/components/Screen";
import { Text } from "@/components/Text";
import type { Moment } from "@/lib/routine";

const add = (moment: Moment) => router.push({ pathname: "/add-product", params: { moment } });

/** Empty routine: the first-launch state (Etat-premier-lancement), same copy as Ma peau. */
export function FirstLaunch() {
  return (
    <Screen
      bottomInset={false}
      header={<Header />}
      contentClassName="pt-9"
      footer={
        <>
          <Button label="Ajouter mes produits du matin" onPress={() => add("morning")} />
          <Button label="Commencer par le soir" variant="quiet" onPress={() => add("evening")} />
          <Text variant="cap" className="text-center">
            Conseils cosmétiques, pas un avis médical.
          </Text>
        </>
      }
    >
      <HomeEmpty hasProducts={false} hasSymptoms={false} />
    </Screen>
  );
}
