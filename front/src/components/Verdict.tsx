import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { Analysis } from "@/api/types";
import { LevelBadge } from "@/components/LevelBadge";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Text } from "@/components/Text";
import { levelTone } from "@/lib/level";

type VerdictProps = {
  analysis: Analysis;
  /** A trial's comparison (V2F-05): the routine's score before it, and its verdict as the badge. */
  compared?: boolean;
};

/** The mockup's .verdict: strip, score out of 10, level badge. Hidden without a level. */
export function Verdict({ analysis, compared = false }: VerdictProps) {
  const { t } = useTranslation();
  const before = compared && analysis.verdict ? analysis.before_score : null;
  const label = before != null ? analysis.verdict : analysis.level;
  const tone = levelTone(label);
  if (!label || !tone) return null;
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <ScoreStrip value={analysis.score ?? 0} variant={tone} />
      </View>
      <View className="flex-row items-baseline gap-1" aria-hidden>
        {before != null ? <Text variant="cap" className="tabular-nums">{`${before} →`}</Text> : null}
        <Text className="font-sans-semibold text-[30px] leading-[30px] tabular-nums">
          {analysis.score ?? 0}
        </Text>
        <Text variant="cap">{t("common.score.suffix")}</Text>
      </View>
      <LevelBadge level={label} />
    </View>
  );
}
