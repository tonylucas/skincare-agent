import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import type { ProductInfo } from "@/api/types";
import { Icon } from "@/components/Icon";
import { Text } from "@/components/Text";
import { TextLink } from "@/components/TextLink";

import { hostOf } from "@/lib/format";

// entered_name is serialized in the store but kept out of the OpenAPI schema (SkipJsonSchema).
type StoredProduct = ProductInfo & { entered_name?: string };

type ProductSheetProps = {
  product: StoredProduct;
  expanded: boolean;
  onToggle: () => void;
};

/** One product of "Tes produits": a row that opens onto its sheet. */
export function ProductSheet({
  product,
  expanded,
  onToggle,
}: ProductSheetProps) {
  const [showSources, setShowSources] = useState(false);
  const sources = product.sources ?? [];
  const ingredients = product.key_ingredients ?? [];
  return (
    <View className={expanded ? "gap-3 px-[18px] py-4" : ""}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={product.name}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        className={`flex-row items-center gap-3 active:opacity-70 ${expanded ? "min-h-11" : "min-h-14 px-4 py-2.5"}`}
      >
        <View className="flex-1 gap-px">
          <Text strong>{product.name}</Text>
          {product.entered_name ? (
            <Text variant="cap">
              Nom retrouvé à partir de « {product.entered_name} »
            </Text>
          ) : null}
        </View>
        <View
          style={expanded ? { transform: [{ rotate: "180deg" }] } : undefined}
        >
          <Icon name="down" size={18} className="text-ink2" />
        </View>
      </Pressable>
      {expanded ? (
        <>
          {ingredients.length ? (
            <Fact label="Ingrédients clés" value={ingredients.join(", ")} />
          ) : null}
          {product.notes ? (
            <Fact label="Points de vigilance" value={product.notes} />
          ) : null}
          {sources.length ? (
            <TextLink
              label={
                showSources
                  ? "Masquer les sources"
                  : `Voir ${sourcesLabel(sources.length)}`
              }
              onPress={() => setShowSources((v) => !v)}
              small
              icon={showSources ? "up" : "down"}
            />
          ) : null}
          {showSources
            ? sources.map((url) => (
                <Pressable
                  key={url}
                  accessibilityRole="link"
                  accessibilityLabel={`Ouvrir la source ${hostOf(url)}`}
                  onPress={() => Linking.openURL(url)}
                  className="min-h-11 justify-center active:opacity-60"
                >
                  <Text variant="callout" tone="accent" numberOfLines={1}>
                    {hostOf(url)}
                  </Text>
                </Pressable>
              ))
            : null}
        </>
      ) : null}
    </View>
  );
}

function sourcesLabel(count: number): string {
  return count > 1 ? `les ${count} sources` : "la source";
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-0.5">
      <Text variant="cap" strong>
        {label}
      </Text>
      <Text variant="callout">{value}</Text>
    </View>
  );
}
