import { router } from "expo-router";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { CurrentTag } from "@/components/CurrentTag";
import { ScoreStrip } from "@/components/ScoreStrip";
import { Sheet } from "@/components/Sheet";
import { shortDate } from "@/lib/format";
import { levelTone } from "@/lib/level";
import type { Evaluated } from "@/lib/versions";

type VersionSelectorProps = {
  /** Every evaluated version (`evaluatedVersions`), oldest first. */
  entries: Evaluated[];
  /** The routine's version number: shown as "Actuelle". */
  current: number | undefined;
  /** The version on screen. */
  selected: number;
  visible: boolean;
  onClose: () => void;
};

const show = (analysis: StoredAnalysis) => router.setParams({ id: analysis.id });

const label = (version: RoutineVersion, current: number | undefined, score: number | null | undefined) =>
  `${version.version === current ? `Ta routine actuelle, V${version.version}` : `V${version.version}`}, ${score} sur 10`;

/** « Toutes tes versions », opened by the result's clock: each evaluated version, the newest first. */
export function VersionSelector({ entries, current, selected, visible, onClose }: VersionSelectorProps) {
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Sheet title="Toutes tes versions" onClose={onClose}>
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
                    onClose();
                    if (!on) show(analysis);
                  }}
                  className={`min-h-[52px] flex-row items-center gap-3 px-3.5 py-1.5 ${i ? "border-t border-line" : ""} ${on ? "bg-accent-soft" : ""}`}
                >
                  <View className="flex-1">
                    <View className="flex-row items-center gap-[5px]">
                      <Text className="font-sans-semibold text-[15px] leading-5 text-ink">{`V${version.version}`}</Text>
                      {version.version === current ? <CurrentTag /> : null}
                    </View>
                    <Text className="font-sans text-[12px] leading-4 text-ink2">
                      {version.version === current
                        ? `Ta routine depuis le ${shortDate(version.adopted_at ?? undefined)}`
                        : "Ancienne routine"}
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
  );
}
