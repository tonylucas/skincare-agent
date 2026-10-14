import { View } from "react-native";

import { Steps, type Step } from "@/components/Steps";
import { Text } from "@/components/Text";

import { DemoCard } from "./DemoCard";

type HomeEmptyProps = { hasProducts: boolean; hasSymptoms: boolean };

/** First launch (no analysis yet): where the user stands on the way to a first analysis. */
export function HomeEmpty({ hasProducts, hasSymptoms }: HomeEmptyProps) {
  const steps: Step[] = [
    { label: "Ta routine de base", state: hasProducts ? "done" : "current" },
    {
      label: "Ce que tu observes sur ta peau",
      state: hasSymptoms ? "done" : hasProducts ? "current" : "todo",
    },
    {
      label: "Ta première analyse · environ 1 min",
      state: hasProducts && hasSymptoms ? "current" : "todo",
    },
  ];
  return (
    <View className="shrink-0 gap-5">
      <Text variant="cap" strong>
        Bienvenue
      </Text>
      {hasProducts ? (
        <>
          <Text variant="display">
            Où en est ta peau ? Décris ce que tu observes.
          </Text>
          <Text tone="ink2">
            Rougeurs, boutons, tiraillements, zones grasses : l’analyse part de
            ce que tu vois, puis regarde ce que ta routine peut y changer.
          </Text>
        </>
      ) : (
        <>
          <Text variant="display">
            Où en est ta peau ? Commençons par ta routine.
          </Text>
          <Text tone="ink2">
            Note les produits que tu utilises presque tous les jours. Les
            exceptions, comme un masque le dimanche, viendront après.
          </Text>
        </>
      )}
      <View className="pt-2">
        <Steps steps={steps} />
      </View>
      {hasProducts ? null : <DemoCard />}
    </View>
  );
}
