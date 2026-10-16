import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

import { Icon } from "./Icon";
import { Text } from "./Text";

type PlateRowProps = {
  title: string;
  /** Small line under the title. */
  caption?: string;
  /** Small line above the title, which then reads as a value ("Ce que tu observes"). */
  overline?: string;
  /** Right side; a pressable row shows a chevron by default. */
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** A row that unfolds what follows it: its chevron points down, or up once open. */
  expanded?: boolean;
};

/** The mockup's .row: a 56 px line of a Plate, usually leading somewhere. */
export function PlateRow({ title, caption, overline, trailing, onPress, accessibilityLabel, expanded }: PlateRowProps) {
  const chevron = expanded == null ? "forward" : expanded ? "up" : "down";
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={expanded == null ? undefined : { expanded }}
      disabled={!onPress}
      onPress={onPress}
      className="min-h-14 w-full flex-row items-center gap-3 px-4 py-2.5 active:opacity-70"
    >
      <View className="flex-1 gap-0.5">
        {overline ? <Text variant="cap">{overline}</Text> : null}
        <Text variant={overline ? "callout" : "body"} strong={!overline}>
          {title}
        </Text>
        {caption ? <Text variant="cap">{caption}</Text> : null}
      </View>
      {trailing ?? (onPress ? <Icon name={chevron} size={18} className="text-ink2" /> : null)}
    </Pressable>
  );
}
