import { useState } from "react";
import { Pressable, Text as NativeText, View } from "react-native";

import type { ProductInfo } from "@/api/types";

import { ProductSheet } from "./ProductSheet";
import { Section } from "./Section";

// Rows shown before "Voir les N autres", as in the mockup.
const VISIBLE = 4;

/** "Tes produits": the sheets the agent found online, the first one open. */
export function ProductList({
  products,
}: {
  products: readonly ProductInfo[];
}) {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [all, setAll] = useState(products.length <= VISIBLE);
  if (!products.length) return null;
  const shown = all ? products : products.slice(0, VISIBLE);
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  return (
    <Section title="Tes produits" aside={String(products.length)}>
      <View className="shrink-0 overflow-hidden rounded-[18px] bg-surface">
        {shown.map((product, i) => (
          <View
            key={`${product.name}-${i}`}
            className={i > 0 ? "border-t border-line" : ""}
          >
            <ProductSheet
              product={product}
              expanded={open.has(i)}
              onToggle={() => toggle(i)}
            />
          </View>
        ))}
        {all ? null : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAll(true)}
            className="min-h-14 justify-center border-t border-line px-4 py-2.5 active:opacity-70"
          >
            <NativeText className="font-sans-semibold text-[17px] leading-[25px] text-accent">
              Voir{" "}
              {products.length - VISIBLE > 1
                ? `les ${products.length - VISIBLE} autres`
                : "l’autre"}
            </NativeText>
          </Pressable>
        )}
      </View>
    </Section>
  );
}
