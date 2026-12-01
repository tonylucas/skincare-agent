import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { Analysis } from "@/api/types";
import { Fine } from "@/components/Fine";
import { Icon } from "@/components/Icon";
import { Plate } from "@/components/Plate";
import { Text } from "@/components/Text";

import { Section } from "./Section";
import { Tips } from "./SymptomsBody";

/** V2F-05 below the verdict: what the trial improves, then what it still needs. Nothing else. */
export function ComparisonBody({ analysis }: { analysis: Analysis }) {
  const { t } = useTranslation();
  const improvements = analysis.improvements ?? [];
  return (
    <>
      {improvements.length ? (
        <Section title={t("analysis.comparison.improves")}>
          <Plate>
            {improvements.map((line, i) => (
              <View key={i} className="min-h-11 flex-row items-start gap-2.5 px-4 py-2.5">
                <View className="mt-0.5">
                  <Icon name="check" size={18} className="text-high" />
                </View>
                <Text className="shrink">{line}</Text>
              </View>
            ))}
          </Plate>
        </Section>
      ) : null}
      <Tips title={t("analysis.comparison.remainingChanges")} adjustments={analysis.adjustments ?? []} />
      <Fine icon="info" className="pb-5 pt-2">
        {t("analysis.comparison.disclaimer")}
      </Fine>
    </>
  );
}
