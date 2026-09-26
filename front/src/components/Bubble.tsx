import { Text, View } from "react-native";

type BubbleProps = { from: "me" | "ai"; children: string };

/** The mockup's .bub: my question on ink, the answer on surface. */
export function Bubble({ from, children }: BubbleProps) {
  const me = from === "me";
  return (
    <View
      accessible
      accessibilityLabel={`${me ? "Toi" : "Réponse"} : ${children}`}
      className={`max-w-[300px] rounded-[20px] px-4 py-3 ${
        me ? "self-end rounded-br-md bg-ink" : "self-start rounded-bl-md bg-surface"
      }`}
    >
      <Text className={`font-sans text-[16px] leading-[23px] ${me ? "text-on-ink" : "text-ink"}`}>{children}</Text>
    </View>
  );
}
