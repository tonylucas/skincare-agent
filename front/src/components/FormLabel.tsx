import type { ReactNode } from "react";
import { Text, View } from "react-native";

type FormLabelProps = {
  label: string;
  /** Under the label, before the field: what to write in it. */
  guide?: string;
  hint?: string;
  children: ReactNode;
};

/** The mockup's .flabel: a caption above a field, with an optional guide under it and hint below the field. */
export function FormLabel({ label, guide, hint, children }: FormLabelProps) {
  return (
    <View className="gap-2">
      <Text className="font-sans-semibold text-[14px] leading-5 text-ink2">{label}</Text>
      {guide ? <Text className="t-cap -mt-1 text-ink2">{guide}</Text> : null}
      {children}
      {hint ? <Text className="t-cap text-ink2">{hint}</Text> : null}
    </View>
  );
}
