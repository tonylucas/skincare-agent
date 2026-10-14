import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { MomentPill } from "@/components/MomentPill";
import { Text } from "@/components/Text";

/** The mockup's .demo (V5-D): opens the example routine's analysis, nothing to fill in. */
export function DemoCard() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Pas tes produits sous la main ? Voir l’analyse d’une routine d’exemple"
      onPress={() => router.push({ pathname: "/analysis", params: { demo: "1" } })}
      className="shrink-0 gap-3 rounded-[18px] border border-line bg-surface px-4 pt-3.5 active:opacity-80"
    >
      <View className="flex-row items-start gap-3">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-accent-soft">
          <Icon name="sparkles" size={20} className="text-accent" />
        </View>
        <View className="flex-1 gap-0.5">
          <Text variant="callout" strong>
            Pas tes produits sous la main ?
          </Text>
          <Text variant="cap">
            Vois une analyse complète sur une routine d’exemple, sans rien remplir.
          </Text>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        <MomentPill moment="am" label="4 produits" />
        <MomentPill moment="pm" label="4 produits" />
      </View>
      <View className="min-h-[46px] flex-row items-center justify-between border-t border-line">
        <Text variant="callout" tone="accent" strong>
          Voir l’analyse
        </Text>
        <Icon name="forward" size={18} className="text-accent" />
      </View>
    </Pressable>
  );
}
