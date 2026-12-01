import { Trans } from "react-i18next";
import { View } from "react-native";

import { ScoreStrip } from "@/components/ScoreStrip";
import { Text } from "@/components/Text";
import { levelTone } from "@/lib/level";

/** The mockup's .mini: a small strip over "8 sur 10", at the end of a row. */
export function MiniScore({ score, level }: { score: number; level: string | null | undefined }) {
  const tone = levelTone(level);
  if (!tone) return null;
  return (
    <View className="w-16 shrink-0 items-end gap-1">
      <View className="w-16">
        <ScoreStrip value={score} variant={tone} small />
      </View>
      <Text variant="cap" className="leading-[14px] tabular-nums">
        <Trans
          i18nKey="common.score.outOfTenStrong"
          values={{ score }}
          components={{ strong: <Text variant="cap" strong tone="ink" /> }}
        />
      </Text>
    </View>
  );
}
