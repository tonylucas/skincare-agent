import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { Icon } from "@/components/Icon";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Text as Label } from "@/components/Text";
import { levelTone } from "@/lib/level";

type VersionSelectorProps = {
  /** The last evaluated versions (`lastEvaluated`), oldest first. */
  entries: { version: RoutineVersion; analysis: StoredAnalysis }[];
  /** The routine's version number: shown as "Actuelle". */
  current: number | undefined;
  /** The version on screen. */
  selected: number;
};

/**
 * The mockup's .vers: the last 4 evaluated versions, to go from one evaluation to another.
 * A trial (never adopted) carries a flask, and takes the accent once selected.
 */
export function VersionSelector({ entries, current, selected }: VersionSelectorProps) {
  if (entries.length < 2) return null;
  return (
    <View className="shrink-0 gap-2">
      <Label variant="cap">{`Tes ${entries.length} dernières versions évaluées`}</Label>
      <View accessibilityRole="tablist" className="flex-row gap-0.5 rounded-[20px] border border-line bg-surface p-1">
        {entries.map(({ version, analysis }) => {
          const on = version.version === selected;
          const trial = !version.adopted_at;
          const name = version.version === current ? "Actuelle" : `V${version.version}`;
          const tone = levelTone(analysis.level);
          return (
            <Pressable
              key={version.version}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${version.version === current ? `Ta routine actuelle, V${version.version}` : `V${version.version}${trial ? ", essai" : ""}`}, ${analysis.score} sur 10`}
              onPress={() => !on && router.setParams({ id: analysis.id })}
              className={`min-h-[62px] flex-1 justify-center gap-[5px] rounded-2xl px-2 py-1.5 ${
                !on ? "" : trial ? "border-2 border-accent bg-accent-soft" : "border-[1.5px] border-ink bg-sunken"
              }`}
            >
              <View className="flex-row items-center justify-center gap-[3px]">
                {trial ? (
                  <Icon name="flask" size={13} className={on ? "text-accent" : "text-ink2 opacity-75"} />
                ) : null}
                <Text className={`font-sans-semibold text-[15px] leading-[18px] ${on ? "text-ink" : "text-ink2"}`}>{name}</Text>
              </View>
              {tone ? <ScoreStrip value={analysis.score ?? 0} variant={tone} small /> : null}
              <Text className={`text-center font-sans-medium text-[11px] leading-[13px] ${on ? "text-ink" : "text-ink2"}`}>
                {`${analysis.score} sur 10`}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
