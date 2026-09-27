import { View } from "react-native";

import { Halo } from "@/components/Halo";
import { Text } from "@/components/Text";

/** No analysis yet: the chat answers from one, so point to Ma peau (layout of V2-Refus-medical). */
export function ChatEmpty() {
  return (
    <View className="gap-5 pt-10">
      <Halo icon="chat" />
      <Text variant="display">Lance d’abord une analyse.</Text>
      <Text>
        Le chat s’appuie sur les conclusions d’une analyse de ta routine. Lance-la depuis Ma peau, puis reviens poser
        tes questions ici.
      </Text>
    </View>
  );
}
