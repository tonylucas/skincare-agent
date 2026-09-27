import { Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Text } from "@/components/Text";

type AccountRowProps = {
  label: string;
  /** Right-aligned value ("3 sur 5 restantes", "V7"). */
  value?: string;
  onPress?: () => void;
  /** Truncates the value to this many lines (a free-text profile). */
  valueLines?: number;
  /** Destructive action, in the low colour ("Supprimer mon compte"). */
  danger?: boolean;
};

/** The mockup's .row with a trailing value; pressable rows get a chevron. */
export function AccountRow({ label, value, valueLines, onPress, danger }: AccountRowProps) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      disabled={!onPress}
      onPress={onPress}
      className="min-h-14 w-full flex-row items-center gap-3 px-4 py-2.5 active:opacity-70"
    >
      <Text variant="body" tone={danger ? "none" : "ink"} className={`${value ? "shrink-0" : "flex-1"} ${danger ? "text-low" : ""}`}>
        {label}
      </Text>
      {value ? (
        <Text variant="callout" tone="ink2" numberOfLines={valueLines} className="flex-1 text-right">
          {value}
        </Text>
      ) : null}
      {onPress ? (
        <View>
          <Icon name="forward" size={18} className="text-ink2" />
        </View>
      ) : null}
    </Pressable>
  );
}
