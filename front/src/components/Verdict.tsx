import { View } from "react-native";

import type { Analysis } from "@/api/types";
import { LevelBadge } from "@/components/LevelBadge";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Text } from "@/components/Text";
import { levelTone } from "@/lib/level";

/** The mockup's .verdict: strip, score out of 10, level badge. Hidden without a level. */
export function Verdict({ analysis }: { analysis: Analysis }) {
  const tone = levelTone(analysis.level);
  if (!analysis.level || !tone) return null;
  return (
    <View className="flex-row items-center gap-3">
      <View className="flex-1">
        <ScoreStrip value={analysis.score ?? 0} variant={tone} />
      </View>
      <View className="flex-row items-baseline gap-1" aria-hidden>
        <Text className="font-sans-semibold text-[30px] leading-[30px] tabular-nums">
          {analysis.score ?? 0}
        </Text>
        <Text variant="cap">sur 10</Text>
      </View>
      <LevelBadge level={analysis.level} />
    </View>
  );
}
