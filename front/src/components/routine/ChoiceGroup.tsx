import { View } from "react-native";

import { Chip } from "@/components/Chip";
import { FormLabel } from "@/components/FormLabel";
import type { IconName } from "@/components/Icon";

type Choice = { label: string; selected: boolean; onPress: () => void; icon?: IconName };

/** A labelled row of chips, as in the add sheet ("Quand", "Quels jours"). */
export function ChoiceGroup({ label, choices }: { label: string; choices: Choice[] }) {
  return (
    <FormLabel label={label}>
      <View className="flex-row flex-wrap gap-2">
        {choices.map((choice) => (
          <Chip key={choice.label} {...choice} />
        ))}
      </View>
    </FormLabel>
  );
}
