import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import type { Adjustment } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { PriorityBars } from "@/components/PriorityBars";
import { Text } from "@/components/Text";

import { AdjustmentMoment } from "@/components/AdjustmentMoment";

type FirstAdjustmentProps = {
  adjustment: Adjustment;
  onPress?: () => void;
  /** Under the change: its reason, on the result. */
  children?: ReactNode;
};

/** The plate "À faire en premier": the top-priority adjustment (Ma peau, the result). */
export function FirstAdjustment({ adjustment, onPress, children }: FirstAdjustmentProps) {
  const { t } = useTranslation();
  return (
    <Plate>
      <PlateItem
        onPress={onPress}
        accessibilityLabel={t("home.firstAdjustment.label", { when: adjustment.when, change: adjustment.change })}
      >
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <PriorityBars
            priority={adjustment.priority}
            label={t("home.firstAdjustment.title")}
          />
          <AdjustmentMoment adjustment={adjustment} />
        </View>
        <Text strong>{adjustment.change}</Text>
        {children}
      </PlateItem>
    </Plate>
  );
}
