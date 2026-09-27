import { Pressable, View } from "react-native";

import type { Analysis } from "@/api/types";
import { Icon } from "@/components/Icon";
import { Text } from "@/components/Text";
import { longDate } from "@/lib/format";

type BaselineLinkProps = { baseline: Analysis; onPress: () => void };

/** "Point de départ": the symptoms analysis a review answers. */
export function BaselineLink({ baseline, onPress }: BaselineLinkProps) {
  const title = `Analyse du ${longDate(baseline.created_at)}, routine V${baseline.routine_version}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Point de départ : ${title}`}
      onPress={onPress}
      className="mt-3 min-h-14 flex-row items-center gap-3 rounded-[18px] bg-surface px-4 py-2.5 active:opacity-70"
    >
      <View className="flex-1 gap-0.5">
        <Text variant="cap">Point de départ</Text>
        <Text strong>{title}</Text>
      </View>
      <Icon name="forward" size={18} className="text-ink2" />
    </Pressable>
  );
}
