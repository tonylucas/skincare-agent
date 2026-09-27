import { View } from "react-native";

import type { Adjustment, Priority } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { PriorityBars } from "@/components/PriorityBars";
import { Text } from "@/components/Text";

import { AdjustmentMoment } from "@/components/AdjustmentMoment";
import { Section } from "./Section";

const ORDER: Record<Priority, number> = { haute: 0, moyenne: 1, basse: 2 };

type AdjustmentListProps = {
  title: string;
  adjustments: readonly Adjustment[];
};

/** "Ce qu'il faut changer": adjustment cards, highest priority first. */
export function AdjustmentList({ title, adjustments }: AdjustmentListProps) {
  if (!adjustments.length) return null;
  const sorted = [...adjustments].sort(
    (a, b) => ORDER[a.priority ?? "moyenne"] - ORDER[b.priority ?? "moyenne"],
  );
  return (
    <Section title={title} aside={String(sorted.length)}>
      <Plate>
        {sorted.map((adjustment, i) => (
          <PlateItem key={i}>
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <PriorityBars
                priority={adjustment.priority ?? "moyenne"}
                label={`Priorité ${adjustment.priority ?? "moyenne"}`}
              />
              <AdjustmentMoment adjustment={adjustment} />
            </View>
            <Text strong>{adjustment.change}</Text>
            <Text variant="callout" tone="ink2">
              {adjustment.reason}
            </Text>
          </PlateItem>
        ))}
      </Plate>
    </Section>
  );
}
