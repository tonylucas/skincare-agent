import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import Animated, {
  cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming,
} from "react-native-reanimated";

import type { Tone } from "@/lib/level";

const FILLED: Record<Tone | "run", string> = {
  low: "bg-low",
  mid: "bg-mid",
  high: "bg-high",
  run: "bg-accent",
};

type ScoreStripProps = {
  /** Filled segments, 0 to 10. While running, the segment after them breathes. */
  value: number;
  /** Colour of the level, or "run" for an analysis in progress. */
  variant: Tone | "run";
  /** The mockup's .strip.sm, in rows and the version selector. */
  small?: boolean;
};

/** The mockup's .strip: the score in 10 segments. */
export function ScoreStrip({ value, variant, small }: ScoreStripProps) {
  const { t } = useTranslation();
  const filled = Math.max(0, Math.min(10, Math.round(value)));
  const running = variant === "run";
  return (
    <View
      className={`flex-row ${small ? "gap-0.5" : "gap-1"}`}
      accessibilityRole={running ? "progressbar" : "image"}
      accessibilityLabel={running ? t("common.scoreStrip.progress") : t("common.scoreStrip.score", { score: filled })}
      accessibilityValue={running ? { min: 0, max: 10, now: filled } : undefined}
    >
      {Array.from({ length: 10 }, (_, i) =>
        running && i === filled ? (
          <Breathing key={i} />
        ) : (
          <View
            key={i}
            className={`flex-1 ${small ? "h-1.5 rounded-sm" : "h-3 rounded-[3px]"} ${i < filled ? FILLED[variant] : "bg-sunken"}`}
          />
        ),
      )}
    </View>
  );
}

/** The "now" segment: 1 → 0.3 → 1 over 1.4 s, held at 0.55 under reduce motion. */
function Breathing() {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    opacity.value = withRepeat(withTiming(0.3, { duration: 700 }), -1, true);
    return () => cancelAnimation(opacity);
  }, [reduceMotion, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: reduceMotion ? 0.55 : opacity.value }));
  return (
    <Animated.View style={[{ flex: 1 }, style]}>
      <View className="h-3 rounded-[3px] bg-accent" />
    </Animated.View>
  );
}
