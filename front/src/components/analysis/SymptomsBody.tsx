import { useState } from "react";
import { View } from "react-native";

import type { Adjustment, Analysis, Cause, ProductInfo } from "@/api/types";
import { Fine } from "@/components/Fine";
import { FirstAdjustment } from "@/components/home/FirstAdjustment";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { PlateRow } from "@/components/PlateRow";
import { Text } from "@/components/Text";
import { firstAdjustment } from "@/hooks/homeSummary";

import { CauseItem } from "./CauseList";
import { Section } from "./Section";

/**
 * V2F-Resultat below the verdict: the one change to make first, the others one line each
 * (their reason on tap), then causes and products folded behind « Détails de l’analyse ».
 */
export function SymptomsBody({ analysis }: { analysis: Analysis }) {
  const adjustments = analysis.adjustments ?? [];
  const first = firstAdjustment(adjustments);
  return (
    <>
      {first ? (
        <FirstAdjustment adjustment={first}>
          <Text variant="cap">{first.reason}</Text>
        </FirstAdjustment>
      ) : null}
      <Tips title="Ce qu’il faut changer" adjustments={adjustments.filter((a) => a !== first)} />
      {/* A review (a trial's comparison) has no causes of its own: what it adds stands in. */}
      <Details
        causes={analysis.causes?.length ? analysis.causes : (analysis.new_causes ?? [])}
        products={analysis.products ?? []}
      />
      <Fine icon="info" className="pb-5 pt-2">
        Conseils cosmétiques, pas un avis médical. Une lésion qui change, saigne
        ou fait mal se montre à un médecin.
      </Fine>
    </>
  );
}

/** One line per adjustment, its reason on tap. */
export function Tips({ title, adjustments }: { title: string; adjustments: readonly Adjustment[] }) {
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  if (!adjustments.length) return null;
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  return (
    <Section title={title}>
      <Plate>
        {adjustments.map((adjustment, i) => (
          <View key={i}>
            <PlateRow
              title={adjustment.change}
              caption={adjustment.when}
              expanded={open.has(i)}
              onPress={() => toggle(i)}
            />
            {open.has(i) ? (
              <Text variant="callout" tone="ink2" className="px-4 pb-3.5">
                {adjustment.reason}
              </Text>
            ) : null}
          </View>
        ))}
      </Plate>
      {open.size ? null : <Text variant="cap">Touche un conseil pour savoir pourquoi.</Text>}
    </Section>
  );
}

/** « Détails de l’analyse »: one plate, its two groups split by a hairline, no nested card. */
function Details({ causes, products }: { causes: readonly Cause[]; products: readonly ProductInfo[] }) {
  const [open, setOpen] = useState(false);
  const parts = [
    causes.length ? "ce qui l’explique" : "",
    products.length ? `tes ${products.length} produit${products.length > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  if (!parts.length) return null;
  const caption = parts.join(", ");
  return (
    <Plate className="mt-3">
      <PlateRow
        title="Détails de l’analyse"
        caption={caption[0].toUpperCase() + caption.slice(1)}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open
        ? causes.map((cause, i) => (
            <View key={`c${i}`}>
              {i ? null : <GroupTitle>Ce qui l’explique</GroupTitle>}
              <CauseItem cause={cause} />
            </View>
          ))
        : null}
      {open
        ? products.map((product, i) => (
            <View key={`p${i}`}>
              {i ? null : <GroupTitle>Tes produits</GroupTitle>}
              <PlateItem className="gap-1.5">
                <Text variant="callout" strong>
                  {product.name}
                </Text>
                {product.key_ingredients?.length ? (
                  <Fact label="Ingrédients clés" value={product.key_ingredients.join(", ")} />
                ) : null}
                {product.notes ? <Fact label="Points de vigilance" value={product.notes} /> : null}
              </PlateItem>
            </View>
          ))
        : null}
    </Plate>
  );
}

function GroupTitle({ children }: { children: string }) {
  return (
    <Text variant="cap" strong accessibilityRole="header" className="px-[18px] pb-0.5 pt-[18px]">
      {children}
    </Text>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Text variant="cap">
      <Text variant="cap" tone="ink" strong>{`${label}\u00a0: `}</Text>
      {value}
    </Text>
  );
}
