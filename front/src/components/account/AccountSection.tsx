import type { ReactNode } from "react";
import { Text as NativeText, View } from "react-native";

import { Plate } from "@/components/Plate";
import { Text } from "@/components/Text";

type AccountSectionProps = { title?: string; footnote?: string; children: ReactNode };

/** A titled group of rows on the Account screen (the mockup's .section: label, plate, caption). */
export function AccountSection({ title, footnote, children }: AccountSectionProps) {
  return (
    <View className="gap-2">
      {title ? (
        // The mockup's .t-label: 12/16, bold, uppercase, .06em.
        <NativeText
          accessibilityRole="header"
          className="px-1 font-sans-bold text-[12px] uppercase leading-4 tracking-[0.72px] text-ink2"
        >
          {title}
        </NativeText>
      ) : null}
      <Plate>{children}</Plate>
      {footnote ? (
        <Text variant="cap" className="px-1">
          {footnote}
        </Text>
      ) : null}
    </View>
  );
}
