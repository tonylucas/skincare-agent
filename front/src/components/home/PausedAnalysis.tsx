import { Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Text } from "@/components/Text";

/** V2P-5's .pausebar: Ma peau, when the latest analysis waits for products to be named. */
export function PausedAnalysis({ count, onOpen }: { count: number; onOpen: () => void }) {
  const title = `Analyse en pause : ${count} ${count > 1 ? "produits" : "produit"} à préciser`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. Ouvrir`}
      onPress={onOpen}
      className="min-h-16 flex-row items-center gap-3 rounded-2xl border-[1.5px] border-accent bg-accent-soft py-3 pl-4 pr-3.5 active:opacity-70"
    >
      <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-surface">
        <Icon name="pause" size={18} className="text-accent" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text variant="callout" strong>
          {title}
        </Text>
        <Text variant="cap">Ton analyse attend ta réponse pour continuer.</Text>
      </View>
      <Icon name="forward" size={18} className="text-accent" />
    </Pressable>
  );
}
