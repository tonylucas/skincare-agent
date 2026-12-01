import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, View } from "react-native";

import type { RoutineVersion, StoredAnalysis } from "@/api/types";
import { CurrentTag } from "@/components/CurrentTag";
import { Sheet } from "@/components/Sheet";
import { Text } from "@/components/Text";
import { adoptedVersions, latestByVersion } from "@/lib/versions";

type VersionSelectorProps = {
  versions: readonly RoutineVersion[];
  analyses: readonly StoredAnalysis[];
  /** The version on screen: its radio is on. */
  selected: number | undefined;
  /** A version's latest analysis, picked. */
  onOpen: (analysis: StoredAnalysis) => void;
  visible: boolean;
  onClose: () => void;
};

/**
 * « Toutes tes versions », opened by the clock on Routine and on a result: each adopted
 * version, the latest first, with its latest score. One never analysed cannot be opened.
 */
export function VersionSelector({ versions, analyses, selected, onOpen, visible, onClose }: VersionSelectorProps) {
  const { t } = useTranslation();
  const latest = latestByVersion(analyses);
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Sheet title={t("common.versionSelector.title")} onClose={onClose}>
        <ScrollView className="max-h-[420px]">
          {adoptedVersions(versions).map(({ version, period }, i) => {
            const on = version.version === selected;
            const analysis = latest.get(version.version);
            const score = analysis?.score;
            return (
              <Pressable
                key={version.version}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled: !analysis }}
                accessibilityLabel={[
                  i
                    ? t("common.versionSelector.version", { version: version.version })
                    : t("common.versionSelector.currentVersion", { version: version.version }),
                  period,
                  score != null ? t("common.score.outOfTen", { score }) : t("common.versionSelector.notAnalysed"),
                ].join(", ")}
                disabled={!analysis}
                onPress={() => {
                  onClose();
                  if (analysis) onOpen(analysis);
                }}
                className={`min-h-[52px] flex-row items-center gap-3.5 px-0.5 py-1.5 ${i ? "border-t border-line" : ""}`}
              >
                <View
                  className={`h-6 w-6 items-center justify-center rounded-full border-2 ${on ? "border-ink" : "border-ink3"}`}
                >
                  {on ? <View className="h-3 w-3 rounded-full bg-ink" /> : null}
                </View>
                <View className="flex-1 gap-px">
                  <View className="flex-row items-center gap-[5px]">
                    <Text strong className="text-[16px] leading-[22px]">{t("common.versionSelector.version", { version: version.version })}</Text>
                    {i ? null : <CurrentTag />}
                  </View>
                  <Text tone="ink2" className="text-[13px] leading-[18px]">{period}</Text>
                </View>
                {score != null ? (
                  <View className="flex-row items-baseline gap-1">
                    <Text strong className="text-[21px] leading-[22px]">{score}</Text>
                    <Text variant="cap">{t("common.score.suffix")}</Text>
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <Text variant="cap">{t("common.versionSelector.adoptedOnly")}</Text>
      </Sheet>
    </Modal>
  );
}
