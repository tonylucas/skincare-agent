import { useState } from "react";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
  const adjustments = analysis.adjustments ?? [];
  const first = firstAdjustment(adjustments);
  return (
    <>
      {first ? (
        <FirstAdjustment adjustment={first}>
          <Text variant="cap">{first.reason}</Text>
        </FirstAdjustment>
      ) : null}
      <Tips title={t("analysis.symptoms.changes")} adjustments={adjustments.filter((a) => a !== first)} />
      {/* A review (a trial's comparison) has no causes of its own: what it adds stands in. */}
      <Details
        causes={analysis.causes?.length ? analysis.causes : (analysis.new_causes ?? [])}
        products={analysis.products ?? []}
      />
      <Fine icon="info" className="pb-5 pt-2">
        {t("analysis.symptoms.disclaimer")}
      </Fine>
    </>
  );
}

/** One line per adjustment, its reason on tap. */
export function Tips({ title, adjustments }: { title: string; adjustments: readonly Adjustment[] }) {
  const { t } = useTranslation();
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
      {open.size ? null : <Text variant="cap">{t("analysis.symptoms.tapForWhy")}</Text>}
    </Section>
  );
}

/** « Détails de l’analyse »: one plate, its two groups split by a hairline, no nested card. */
function Details({ causes, products }: { causes: readonly Cause[]; products: readonly ProductInfo[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const parts = [
    causes.length ? t("analysis.symptoms.detailsCauses") : "",
    products.length ? t("analysis.symptoms.detailsProducts", { count: products.length }) : "",
  ].filter(Boolean);
  if (!parts.length) return null;
  const caption = parts.join(", ");
  return (
    <Plate className="mt-3">
      <PlateRow
        title={t("analysis.symptoms.details")}
        caption={caption[0].toUpperCase() + caption.slice(1)}
        expanded={open}
        onPress={() => setOpen(!open)}
      />
      {open
        ? causes.map((cause, i) => (
            <View key={`c${i}`}>
              {i ? null : <GroupTitle>{t("analysis.symptoms.causes")}</GroupTitle>}
              <CauseItem cause={cause} />
            </View>
          ))
        : null}
      {open
        ? products.map((product, i) => (
            <View key={`p${i}`}>
              {i ? null : <GroupTitle>{t("analysis.symptoms.products")}</GroupTitle>}
              <PlateItem className="gap-1.5">
                <Text variant="callout" strong>
                  {product.name}
                </Text>
                {product.key_ingredients?.length ? (
                  <Fact label={t("analysis.symptoms.keyIngredients")} value={product.key_ingredients.join(", ")} />
                ) : null}
                {product.notes ? <Fact label={t("analysis.symptoms.warnings")} value={product.notes} /> : null}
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
  const { t } = useTranslation();
  return (
    <Text variant="cap">
      <Text variant="cap" tone="ink" strong>
        {t("analysis.symptoms.fact", { label })}
      </Text>
      {value}
    </Text>
  );
}
