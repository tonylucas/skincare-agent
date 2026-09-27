import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { Icon, type IconName } from "./Icon";

type NoteProps = { children: ReactNode; icon?: IconName };

/** The mockup's .note: an accent-tinted information block. */
export function Note({ children, icon = "info" }: NoteProps) {
  return (
    <View className="flex-row items-start gap-2.5 rounded-[14px] bg-accent-soft px-3.5 py-3">
      <View className="mt-px">
        <Icon name={icon} size={18} className="text-accent" />
      </View>
      <Text className="flex-1 font-sans text-[15px] leading-[21px] text-ink">{children}</Text>
    </View>
  );
}
