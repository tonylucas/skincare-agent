import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { Icon } from "@/components/Icon";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Sheet } from "@/components/Sheet";
import { Text as Label } from "@/components/Text";
import { shortDate } from "@/lib/format";
import { levelTone } from "@/lib/level";
import type { Evaluated } from "@/lib/versions";

type VersionSelectorProps = {
  /** Every evaluated version (`evaluatedVersions`), oldest first: the « ··· » list. */
  entries: Evaluated[];
  /** The bar's cells and how many are behind « ··· » (`selectorCells`). */
  cells: { shown: Evaluated[]; hidden: number };
  /** The routine's version number: shown as "Actuelle". */
  current: number | undefined;
  /** The version on screen. */
  selected: number;
  /** Each cell's horizontal centre in the bar, for the trial band's tip. */
  onCellLayout?: (version: number, x: number) => void;
};

const show = (analysis: StoredAnalysis) => router.setParams({ id: analysis.id });

const label = (version: RoutineVersion, current: number | undefined, score: number | null | undefined) =>
  `${version.version === current ? `Ta routine actuelle, V${version.version}` : `V${version.version}${version.adopted_at ? "" : ", essai"}`}, ${score} sur 10`;

/**
 * V3-Barre-versions: 4 evaluated versions at most, the newest on the right, the routine pinned
 * first. Older ones are behind a « ··· » cell, which opens the whole history. A trial (never
 * adopted) carries a flask, and takes the accent once selected.
 */
export function VersionSelector({ entries, cells, current, selected, onCellLayout }: VersionSelectorProps) {
  const [all, setAll] = useState(false);
  if (entries.length < 2) return null;
  return (
    <View className="shrink-0 gap-2">
      <Label variant="cap">Tes versions évaluées</Label>
      <View accessibilityRole="tablist" className="flex-row gap-0.5 rounded-[20px] border border-line bg-surface p-1">
        {cells.hidden ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${cells.hidden} ${cells.hidden > 1 ? "versions plus anciennes" : "version plus ancienne"}`}
            onPress={() => setAll(true)}
            className="min-h-[62px] w-[58px] shrink-0 items-center justify-center gap-0.5 rounded-2xl bg-sunken"
          >
            <Text className="font-sans-bold text-[18px] leading-[14px] tracking-[1px] text-ink">···</Text>
            <Text className="font-sans text-[11px] leading-[13px] text-ink2">{`${cells.hidden} de plus`}</Text>
          </Pressable>
        ) : null}
        {cells.shown.map(({ version, analysis }) => {
          const on = version.version === selected;
          const trial = !version.adopted_at;
          const name = version.version === current ? "Actuelle" : `V${version.version}`;
          const tone = levelTone(analysis.level);
          return (
            <Pressable
              key={version.version}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={label(version, current, analysis.score)}
              onPress={() => !on && show(analysis)}
              onLayout={(e) => onCellLayout?.(version.version, e.nativeEvent.layout.x + e.nativeEvent.layout.width / 2)}
              className={`min-h-[62px] min-w-0 flex-1 justify-center gap-[5px] rounded-2xl px-2 py-1.5 ${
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
      <Modal transparent visible={all} animationType="fade" onRequestClose={() => setAll(false)}>
        <Sheet title="Toutes tes versions" onClose={() => setAll(false)}>
          <ScrollView className="max-h-[420px]">
            <View className="overflow-hidden rounded-[18px] bg-bg">
              {[...entries].reverse().map(({ version, analysis }, i) => {
                const on = version.version === selected;
                const tone = levelTone(analysis.level);
                return (
                  <Pressable
                    key={version.version}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={label(version, current, analysis.score)}
                    onPress={() => {
                      setAll(false);
                      if (!on) show(analysis);
                    }}
                    className={`min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5 ${i ? "border-t border-line" : ""} ${on ? "bg-accent-soft" : ""}`}
                  >
                    <View className="flex-1">
                      <View className="flex-row items-center gap-[5px]">
                        {version.adopted_at ? null : <Icon name="flask" size={13} className="text-ink" />}
                        <Text className="font-sans-semibold text-[15px] leading-5 text-ink">{`V${version.version}`}</Text>
                        {version.version === current ? (
                          <View className="min-h-5 justify-center rounded-[10px] border border-ink3 bg-sunken px-[7px]">
                            <Text className="font-sans-bold text-[11px] text-ink">Actuelle</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text className="font-sans text-[12px] leading-4 text-ink2">
                        {version.version === current
                          ? `Ta routine depuis le ${shortDate(version.adopted_at ?? undefined)}`
                          : version.adopted_at
                            ? "Ancienne routine"
                            : "Essai"}
                      </Text>
                    </View>
                    <View className="w-16 items-end gap-[3px]">
                      {tone ? (
                        <View className="w-full">
                          <ScoreStrip value={analysis.score ?? 0} variant={tone} small />
                        </View>
                      ) : null}
                      <Text className="font-sans text-[12px] text-ink2">{`${analysis.score} sur 10`}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </Sheet>
      </Modal>
    </View>
  );
}
