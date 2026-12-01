import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { Analysis } from "@/api/types";
import { Text } from "@/components/Text";
import { TextLink } from "@/components/TextLink";
import { Verdict } from "@/components/Verdict";
import { formatDay } from "@/lib/format";

type LatestAnalysisProps = { analysis: Analysis; onOpen: () => void };

/** Date, headline, verdict (score and level) and the link to the full analysis. */
export function LatestAnalysis({ analysis, onOpen }: LatestAnalysisProps) {
  const { t } = useTranslation();
  const { created_at, headline } = analysis;
  return (
    <View className="shrink-0 gap-3.5">
      <Text variant="cap">
        {created_at ? t("home.latest.dated", { date: formatDay(created_at) }) : t("home.latest.title")}
      </Text>
      <Text variant="display">{headline}</Text>
      <Verdict analysis={analysis} />
      <TextLink label={t("home.seeAnalysis")} onPress={onOpen} className="-mt-1.5" />
    </View>
  );
}
