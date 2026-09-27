import { Text, View } from "react-native";

/** The mockup's .vtag: "V8", ahead of a version's row. */
export function VersionTag({ version }: { version: number }) {
  return (
    <View className="h-7 min-w-10 shrink-0 items-center justify-center rounded-[9px] bg-sunken px-2">
      <Text className="font-sans-bold text-[14px] leading-[18px] text-ink">{`V${version}`}</Text>
    </View>
  );
}
