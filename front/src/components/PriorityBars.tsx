import { Text, View } from "react-native";

import type { Priority } from "@/api/types";

const FILLED: Record<Priority, number> = { haute: 3, moyenne: 2, basse: 1 };

type PriorityBarsProps = { priority: Priority; label: string };

/** The mockup's .pri: three bars, filled by priority, then the label. */
export function PriorityBars({ priority, label }: PriorityBarsProps) {
  return (
    <View className="flex-row items-center gap-2">
      <View className="flex-row gap-0.5" aria-hidden>
        {[0, 1, 2].map((i) => (
          <View key={i} className={`h-1.5 w-2.5 rounded-sm ${i < FILLED[priority] ? "bg-ink" : "bg-sunken"}`} />
        ))}
      </View>
      <Text className="font-sans-semibold text-[13px] leading-[18px] text-ink2">{label}</Text>
    </View>
  );
}
