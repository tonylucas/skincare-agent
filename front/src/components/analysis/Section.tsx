import type { ReactNode } from "react";
import { View } from "react-native";

import { Text } from "@/components/Text";

type SectionProps = {
  title: string;
  /** Right of the title: a count ("3") or a summary ("1 corrigée sur 3"). */
  aside?: string;
  children: ReactNode;
};

/** The mockup's .sec with its .sechd. */
export function Section({ title, aside, children }: SectionProps) {
  return (
    <View className="gap-3 pt-3">
      <View className="flex-row items-baseline justify-between gap-2">
        <Text variant="head">{title}</Text>
        {aside ? (
          <Text variant="cap" className="tabular-nums">
            {aside}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}
