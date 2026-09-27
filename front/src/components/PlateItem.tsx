import type { ReactNode } from "react";
import { Pressable, View } from "react-native";

type PlateItemProps = {
  children: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Gap between lines; the mockup uses 8 by default, 4 to 12 elsewhere. */
  className?: string;
};

/** The mockup's .item: a padded block inside a Plate (an adjustment, a cause…). */
export function PlateItem({ children, onPress, accessibilityLabel, className = "gap-2" }: PlateItemProps) {
  const style = `px-[18px] py-4 ${className}`;
  if (!onPress) return <View className={style}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={`${style} active:opacity-70`}
    >
      {children}
    </Pressable>
  );
}
