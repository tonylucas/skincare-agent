import type { ReactNode } from "react";
import { Text, View } from "react-native";

type FormLabelProps = { label: string; hint?: string; children: ReactNode };

/** The mockup's .flabel: a caption above a field, with an optional hint below it. */
export function FormLabel({ label, hint, children }: FormLabelProps) {
  return (
    <View className="gap-2">
      <Text className="font-sans-semibold text-[14px] leading-5 text-ink2">{label}</Text>
      {children}
      {hint ? <Text className="t-cap text-ink2">{hint}</Text> : null}
    </View>
  );
}
