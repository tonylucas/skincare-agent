import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";

type ConsentCheckboxProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
};

/** The health-data consent card: the whole plate toggles the 24 px box. */
export function ConsentCheckbox({ checked, onChange }: ConsentCheckboxProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      className="flex-row items-start gap-3.5 rounded-[18px] bg-surface p-4 active:opacity-80"
    >
      <View
        className={`h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 border-ink ${checked ? "bg-ink" : ""}`}
      >
        {checked ? <Icon name="check" size={16} className="text-on-ink" /> : null}
      </View>
      <View className="flex-1 gap-1.5">
        <Text className="t-callout text-ink">
          J’accepte que mes symptômes, qui sont des données de santé, soient traités pour produire mes analyses.
        </Text>
        <Text className="t-cap text-ink2">
          Obligatoire. Tu peux retirer ton accord et tout supprimer depuis ton compte.
        </Text>
      </View>
    </Pressable>
  );
}
