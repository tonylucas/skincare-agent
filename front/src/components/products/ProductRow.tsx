import { router } from "expo-router";
import { Pressable, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Text } from "@/components/Text";
import type { Product } from "@/lib/products";

import { UseStamp, spokenUse } from "./UseStamp";

/** A product of Mes produits: its name and where it sits; opens its page. */
export function ProductRow({ product, detailed }: { product: Product; detailed?: boolean }) {
  // A product of the routine shows its steps only: trials mostly repeat the routine, their
  // detail lives on the product's page. One only in trials shows where, step included.
  const stamps = product.uses.some((u) => !u.trial) ? product.uses.filter((u) => !u.trial) : product.uses;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[product.name, ...stamps.map(spokenUse)].join(", ")}
      onPress={() => router.push({ pathname: "/product", params: { name: product.name } })}
      className="min-h-16 flex-row items-center gap-3 px-4 py-[11px] active:opacity-70"
    >
      <View className="min-w-0 flex-1 gap-1.5">
        <Text strong numberOfLines={1} className="text-[16px] leading-[21px]">
          {product.name}
        </Text>
        {stamps.length ? (
          <View className="flex-row flex-wrap gap-1.5">
            {stamps.map((use) => (
              <UseStamp key={`${use.version}-${use.moment}`} use={use} detailed={detailed} />
            ))}
          </View>
        ) : null}
      </View>
      <Icon name="forward" size={18} className="text-ink2" />
    </Pressable>
  );
}
