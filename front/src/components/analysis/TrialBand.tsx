import { Text, View } from "react-native";

import { Icon } from "@/components/Icon";
import { Text as Label } from "@/components/Text";

type TrialBandProps = {
  version: number;
  /** The routine's version, the one the trial is weighed against. */
  current: number | undefined;
  /** Where its tip points along the selector, in px from its left edge; none without a selector. */
  caret?: number;
};

/** The mockup's .tband: under the version selector, says the selected version is a trial. */
export function TrialBand({ version, current, caret }: TrialBandProps) {
  return (
    <View accessibilityRole="summary" className="-mt-1 flex-row items-start gap-3 rounded-2xl bg-accent-soft px-4 py-3.5">
      {caret !== undefined ? (
        <View
          aria-hidden
          className="absolute -top-1.5 -ml-1.5 h-3 w-3 rotate-45 rounded-[2px] bg-accent-soft"
          style={{ left: caret }}
        />
      ) : null}
      <View className="h-9 w-9 items-center justify-center rounded-full bg-accent">
        <Icon name="flask" size={18} className="text-on-ink" />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-sans-semibold text-[16px] leading-[22px] text-ink">{`Essai V${version}, pas encore ta routine`}</Text>
        <Label variant="cap" className="text-[14px] leading-5">
          {`${current ? `Évalué face à la V${current}, ta routine actuelle. ` : ""}Rien ne change tant que tu ne l’adoptes pas.`}
        </Label>
      </View>
    </View>
  );
}
