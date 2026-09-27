import type { ReactNode } from "react";
import { View } from "react-native";

type HeaderProps = {
  /** Left side: a title block, a date caption or a BackLink. */
  children?: ReactNode;
  /** Right side: an IconButton, a caption, a chip. */
  right?: ReactNode;
  /** Tighter left padding, for a BackLink whose chevron sits near the edge. */
  back?: boolean;
};

/** The mockup's .hdr. */
export function Header({ children, right, back }: HeaderProps) {
  return (
    <View className={`min-h-12 shrink-0 flex-row items-center justify-between gap-2 pr-3 ${back ? "pl-1.5" : "pl-5"}`}>
      {children ?? <View />}
      {right}
    </View>
  );
}
