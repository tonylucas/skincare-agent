import { Text, View } from "react-native";

/** The mockup's .tag2: marks the routine's version. */
export function CurrentTag() {
  return (
    <View className="min-h-5 justify-center rounded-[10px] border border-ink3 bg-sunken px-[7px]">
      <Text className="font-sans-bold text-[11px] text-ink">Actuelle</Text>
    </View>
  );
}
