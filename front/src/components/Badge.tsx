import { Text, View } from "react-native";

import type { Tone } from "@/lib/level";

const TONES: Record<Tone | "neutral", [string, string]> = {
  low: ["bg-low-soft", "text-low"],
  mid: ["bg-mid-soft", "text-mid"],
  high: ["bg-high-soft", "text-high"],
  neutral: ["bg-sunken", "text-ink2"],
};

type BadgeProps = { label: string; tone: Tone | null; className?: string };

/** The mockup's .badge: a ready-made label (level, cause status) on its tone. Parents align it. */
export function Badge({ label, tone, className = "" }: BadgeProps) {
  const [bg, fg] = TONES[tone ?? "neutral"];
  return (
    <View className={`min-h-[26px] flex-row items-center rounded-[13px] px-2.5 ${bg} ${className}`}>
      <Text className={`font-sans-bold text-[13px] leading-[18px] ${fg}`}>{label}</Text>
    </View>
  );
}
