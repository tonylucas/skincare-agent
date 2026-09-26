import { useUnstableNativeVariable } from "nativewind";
import { isValidElement, useMemo, type ReactNode } from "react";
import { Linking, Platform, Text, type TextStyle, View, type ViewStyle } from "react-native";
import { Renderer, useMarkdown, type MarkedStyles } from "react-native-marked";

/** Only web links open; anything else (javascript:, file:, app schemes) stays plain text. */
export const isSafeUrl = (href: string) => /^https?:\/\//i.test(href.trim());

/** The text of rendered children: an unsafe link's nested bold or italics carry the link look. */
function plainText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return "";
}

class BubbleRenderer extends Renderer {
  link(children: string | ReactNode[], href: string, styles?: TextStyle): ReactNode {
    if (!isSafeUrl(href)) return <Text key={this.getKey()}>{plainText(children)}</Text>;
    return (
      <Text
        key={this.getKey()}
        accessibilityRole="link"
        onPress={() => Linking.openURL(href).catch(() => {})}
        style={styles}
      >
        {children}
      </Text>
    );
  }

  // One block per list: the container's gap spaces blocks, not every bullet.
  list(ordered: boolean, li: ReactNode[], listStyle?: ViewStyle, textStyle?: TextStyle, startIndex?: number): ReactNode {
    return <View key={this.getKey()}>{super.list(ordered, li, listStyle, textStyle, startIndex)}</View>;
  }

  // No remote images in a chat bubble: they would load third-party URLs.
  image(): ReactNode {
    return null;
  }

  linkImage(): ReactNode {
    return null;
  }
}

// A theme token as a style colour: CSS var() on web (where NativeWind's hook is a no-op
// that logs on every call), the resolved value on native. Chosen once per platform.
const webToken = (name: string) => `var(--${name})`;
// ponytail: NativeWind's "unstable" variable hook (typed from its web build, hence the
// cast); swap for its stable API when v5 lands.
const useNativeToken = (name: string) => useUnstableNativeVariable(`--${name}`) as unknown as string;
const useToken = Platform.OS === "web" ? webToken : useNativeToken;

function useBubbleStyles(): MarkedStyles {
  const ink = useToken("ink");
  const ink2 = useToken("ink2");
  const accent = useToken("accent");
  const line = useToken("line");
  const sunken = useToken("sunken");
  return useMemo(() => {
    // fontStyle, fontWeight and opacity reset the library defaults (italic links and code,
    // weight 300 code, faded quotes), which it merges under these styles.
    const text: TextStyle = {
      fontFamily: "BricolageGrotesque_400Regular",
      fontSize: 16,
      lineHeight: 23,
      fontStyle: "normal",
      color: ink,
    };
    const strong: TextStyle = { ...text, fontFamily: "BricolageGrotesque_600SemiBold", fontWeight: "600" };
    const heading: TextStyle = { ...strong, marginVertical: 0, paddingBottom: 0, borderBottomWidth: 0 };
    return {
      text,
      strong,
      em: { ...text, fontStyle: "italic" },
      strikethrough: { ...text, textDecorationLine: "line-through" },
      link: { ...text, color: accent, textDecorationLine: "underline" },
      paragraph: { paddingVertical: 0 },
      h1: heading,
      h2: heading,
      h3: heading,
      h4: heading,
      h5: heading,
      h6: heading,
      li: { ...text, color: ink2 },
      list: { paddingRight: 8 },
      codespan: { ...text, fontSize: 15, fontWeight: "400", backgroundColor: sunken },
      code: { backgroundColor: sunken, padding: 8, borderRadius: 8 },
      codeText: { ...text, fontSize: 15 },
      blockquote: { borderLeftColor: line, borderLeftWidth: 3, paddingLeft: 12, opacity: 1 },
      hr: { borderBottomColor: line, borderBottomWidth: 1 },
      // ponytail: the library sizes columns on the window width, so a table scrolls
      // sideways inside the bubble; tell the chat prompt to avoid tables if that bites.
      table: { borderColor: line, borderWidth: 1 },
      tableCell: { padding: 4 },
    };
  }, [ink, ink2, accent, line, sunken]);
}

/** The assistant's Markdown answer, styled for an ai bubble (16/23, compact blocks). */
export function MarkdownText({ children }: { children: string }) {
  const styles = useBubbleStyles();
  const renderer = useMemo(() => new BubbleRenderer(), []);
  const elements = useMarkdown(children, { styles, renderer });
  return <View className="gap-2">{elements}</View>;
}
