import { Pressable, Text } from "react-native";

import { Icon } from "@/components/Icon";

type AskFieldProps = { label: string; onPress: () => void };

/** The foot's .field: looks like the chat input, opens the chat on this routine version. */
export function AskField({ label, onPress }: AskFieldProps) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-[54px] w-full flex-row items-center gap-2.5 rounded-2xl border border-line bg-surface pl-4 pr-1.5 active:opacity-70"
    >
      <Icon name="chat" size={20} className="text-ink2" />
      <Text className="flex-1 font-sans text-[16px] text-ink2">{label}</Text>
    </Pressable>
  );
}
