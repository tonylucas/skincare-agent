import { useUnstableNativeVariable } from "nativewind";
import { useMemo, type ReactNode } from "react";
import { Linking, Text, type TextStyle, View } from "react-native";
import { Renderer, useMarkdown, type MarkedStyles } from "react-native-marked";

/** Only web links open; anything else (javascript:, file:, app schemes) stays plain text. */
export const isSafeUrl = (href: string) => /^https?:\/\//i.test(href.trim());

class BubbleRenderer extends Renderer {
  link(children: string | ReactNode[], href: string, styles?: TextStyle): ReactNode {
    const safe = isSafeUrl(href);
    return (
      <Text
        key={this.getKey()}
        accessibilityRole={safe ? "link" : undefined}
        onPress={safe ? () => Linking.openURL(href).catch(() => {}) : undefined}
        style={safe ? styles : undefined}
      >
        {children}
      </Text>
    );
  }

  // No remote images in a chat bubble: they would load third-party URLs.
  image(): ReactNode {
    return null;
  }

  linkImage(): ReactNode {
    return null;
  }
}

// A theme token as a style colour: CSS var() on web, the resolved value on native.
// ponytail: NativeWind's "unstable" variable hook; swap for its stable API when v5 lands.
function useToken(name: string): string {
  return (useUnstableNativeVariable(`--${name}`) as string | undefined) ?? `var(--${name})`;
}

function useBubbleStyles(): MarkedStyles {
  const ink = useToken("ink");
  const ink2 = useToken("ink2");
  const accent = useToken("accent");
  const line = useToken("line");
  const sunken = useToken("sunken");
  return useMemo(() => {
    const text: TextStyle = { fontFamily: "BricolageGrotesque_400Regular", fontSize: 16, lineHeight: 23, color: ink };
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
      codespan: { ...text, fontSize: 15, backgroundColor: sunken },
      code: { backgroundColor: sunken, padding: 8, borderRadius: 8 },
      codeText: { ...text, fontSize: 15 },
      blockquote: { borderLeftColor: line, borderLeftWidth: 3, paddingLeft: 12 },
      hr: { borderBottomColor: line, borderBottomWidth: 1 },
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
