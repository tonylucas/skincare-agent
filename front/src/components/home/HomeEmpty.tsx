import { router } from "expo-router";
import { View } from "react-native";

import { Steps, type Step } from "@/components/Steps";
import { Text } from "@/components/Text";

import { DemoCard } from "./DemoCard";

type HomeEmptyProps = {
  /** "4 produits le matin, 3 le soir"; empty while the routine has no active product. */
  routine?: string;
  /** The summary of what the user observes; empty while nothing is noted. */
  observed?: string;
  onEditObserved?: () => void;
};

/** First launch (no analysis yet): where the user stands on the way to a first analysis. */
export function HomeEmpty({ routine, observed, onEditObserved }: HomeEmptyProps) {
  const hasProducts = !!routine;
  const hasSymptoms = !!observed;
  const steps: Step[] = [
    hasProducts
      ? {
          label: "Ta routine de base",
          caption: routine,
          state: "done",
          action: { label: "Voir", onPress: () => router.push("/routine") },
        }
      : { label: "Ta routine de base", state: "current" },
    {
      label: "Ce que tu observes",
      caption: observed,
      state: hasSymptoms ? "done" : hasProducts ? "current" : "todo",
      action:
        hasProducts && onEditObserved
          ? { label: hasSymptoms ? "Modifier" : "Décrire", onPress: onEditObserved }
          : undefined,
    },
    {
      label: "Ta première analyse",
      caption: "Environ 1 minute",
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
            L’analyse part de ce que tu vois, puis regarde ce que ta routine
            peut y changer.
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
