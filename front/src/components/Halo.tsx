import { View } from "react-native";

import { Icon, type IconName } from "./Icon";

/** The mockup's .halo: a large icon on an accent disc, above a state's title. */
export function Halo({ icon }: { icon: IconName }) {
  return (
    <View className="h-16 w-16 items-center justify-center rounded-full bg-accent-soft">
      <Icon name={icon} size={30} className="text-accent" />
    </View>
  );
}
