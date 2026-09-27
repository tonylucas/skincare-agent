import { Text, View } from "react-native";

import type { Adjustment } from "@/api/types";
import { Icon } from "./Icon";
import { MomentPill } from "./MomentPill";

/** Adjustment.when on its moment's pill; "both" gets a neutral pill with sun and moon. */
export function AdjustmentMoment({ adjustment }: { adjustment: Adjustment }) {
  const { moment, when } = adjustment;
  if (moment !== "both") return <MomentPill moment={moment === "morning" ? "am" : "pm"} label={when} />;
  return (
    <View className="min-h-7 flex-row items-center gap-1.5 rounded-[14px] bg-sunken pl-2 pr-2.5">
      <View className="flex-row gap-0.5">
        <Icon name="sun" size={14} className="text-ink" />
        <Icon name="moon" size={14} className="text-ink" />
      </View>
      <Text className="font-sans-semibold text-[13px] leading-[18px] text-ink">{when}</Text>
    </View>
  );
}
