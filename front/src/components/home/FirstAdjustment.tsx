import { View } from "react-native";

import type { Adjustment } from "@/api/types";
import { Plate } from "@/components/Plate";
import { PlateItem } from "@/components/PlateItem";
import { PriorityBars } from "@/components/PriorityBars";
import { Text } from "@/components/Text";

import { AdjustmentMoment } from "@/components/AdjustmentMoment";

type FirstAdjustmentProps = { adjustment: Adjustment; onPress: () => void };

/** The plate "À faire en premier": the top-priority adjustment of the latest analysis. */
export function FirstAdjustment({ adjustment, onPress }: FirstAdjustmentProps) {
  return (
    <Plate>
      <PlateItem
        onPress={onPress}
        accessibilityLabel={`À faire en premier, ${adjustment.when} : ${adjustment.change}`}
      >
        <View className="flex-row items-center justify-between gap-2">
          <PriorityBars
            priority={adjustment.priority}
            label="À faire en premier"
          />
          <AdjustmentMoment adjustment={adjustment} />
        </View>
        <Text strong>{adjustment.change}</Text>
      </PlateItem>
    </Plate>
  );
}
