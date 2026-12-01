import { router } from "expo-router";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  const hasProducts = !!routine;
  const hasSymptoms = !!observed;
  const steps: Step[] = [
    hasProducts
      ? {
          label: t("home.empty.routine"),
          caption: routine,
          state: "done",
          action: { label: t("home.empty.see"), onPress: () => router.push("/routine") },
        }
      : { label: t("home.empty.routine"), state: "current" },
    {
      label: t("home.observed.title"),
      caption: observed,
      state: hasSymptoms ? "done" : hasProducts ? "current" : "todo",
      action:
        hasProducts && onEditObserved
          ? { label: hasSymptoms ? t("common.edit") : t("home.empty.describe"), onPress: onEditObserved }
          : undefined,
    },
    {
      label: t("home.empty.firstAnalysis"),
      caption: t("home.empty.duration"),
      state: hasProducts && hasSymptoms ? "current" : "todo",
    },
  ];
  return (
    <View className="shrink-0 gap-5">
      <Text variant="cap" strong>
        {t("home.empty.welcome")}
      </Text>
      {hasProducts ? (
        <>
          <Text variant="display">{t("home.empty.describeTitle")}</Text>
          <Text tone="ink2">{t("home.empty.describeText")}</Text>
        </>
      ) : (
        <>
          <Text variant="display">{t("home.empty.routineTitle")}</Text>
          <Text tone="ink2">{t("home.empty.routineText")}</Text>
        </>
      )}
      <View className="pt-2">
        <Steps steps={steps} />
      </View>
      {hasProducts ? null : <DemoCard />}
    </View>
  );
}
