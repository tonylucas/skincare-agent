import { Text, View } from "react-native";

import { MarkdownText } from "@/components/chat/MarkdownText";

type BubbleProps = { from: "me" | "ai"; children: string };

/** The mockup's .bub: my question on ink, the answer on surface. */
export function Bubble({ from, children }: BubbleProps) {
  const me = from === "me";
  return (
    <View
      // Only my bubble is one element: the answer exposes its text and links, not raw Markdown.
      accessible={me}
      accessibilityLabel={me ? `Toi : ${children}` : undefined}
      className={`max-w-[300px] rounded-[20px] px-4 py-3 ${
        me ? "self-end rounded-br-md bg-ink" : "self-start rounded-bl-md bg-surface"
      }`}
    >
      {me ? (
        <Text className="font-sans text-[16px] leading-[23px] text-on-ink">{children}</Text>
      ) : (
        <MarkdownText>{children}</MarkdownText>
      )}
    </View>
  );
}
