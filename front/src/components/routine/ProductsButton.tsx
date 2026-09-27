import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { Icon } from "@/components/Icon";

/**
 * The V4 mockup's .pill in the Routine header: the way to Mes produits. No count, unlike
 * the mockup: with it, "Ma routine" no longer fits beside the pill on a phone.
 */
export function ProductsButton() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mes produits"
      onPress={() => router.push("/products")}
      className="min-h-11 justify-center active:opacity-70"
    >
      <View className="min-h-9 flex-row items-center gap-1.5 rounded-[18px] bg-sunken pl-2.5 pr-3">
        <Icon name="box" size={18} />
        <Text numberOfLines={1} className="font-sans-semibold text-[14px] leading-[18px] text-ink">
          Mes produits
        </Text>
      </View>
    </Pressable>
  );
}
