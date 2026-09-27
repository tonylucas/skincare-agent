import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";

/** The mockup's .trialchip: names the trial on every screen that shows one. */
export function TrialChip({ label }: { label: string }) {
  return (
    <View className="min-h-[30px] flex-row items-center gap-1.5 self-start rounded-[15px] bg-accent px-3">
      <Icon name="flask" size={16} className="text-on-ink" />
      <Text className="font-sans-bold text-[14px] leading-[18px] text-on-ink">{label}</Text>
    </View>
  );
}

/** The mockup's .trialframe: an accent outline around the screen, so a trial never passes for the routine. */
export function TrialFrame() {
  return (
    <View
      pointerEvents="none"
      aria-hidden
      className="absolute inset-1.5 rounded-[44px] border-2 border-accent"
    />
  );
}
