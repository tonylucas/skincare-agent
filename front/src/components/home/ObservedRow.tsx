import { Pressable, View } from "react-native";

import { Plate } from "@/components/Plate";
import { Text } from "@/components/Text";

type ObservedRowProps = { symptoms: string; onEdit: () => void };

/** "Ce que tu observes": the saved symptoms, and "Modifier" to open the edit sheet. */
export function ObservedRow({ symptoms, onEdit }: ObservedRowProps) {
  const empty = !symptoms.trim();
  const shown = empty ? "Rien de noté pour l’instant" : symptoms;
  return (
    <Plate>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ce que tu observes : ${shown}. Modifier`}
        onPress={onEdit}
        className="min-h-16 w-full flex-row items-center gap-3 py-3 pl-[18px] pr-4 active:opacity-70"
      >
        <View className="flex-1 gap-0.5">
          <Text variant="cap">Ce que tu observes</Text>
          <Text
            variant="callout"
            tone={empty ? "ink2" : "ink"}
            numberOfLines={3}
          >
            {shown}
          </Text>
        </View>
        <Text variant="callout" tone="accent" strong>
          Modifier
        </Text>
      </Pressable>
    </Plate>
  );
}
