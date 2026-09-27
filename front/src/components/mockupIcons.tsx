import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

type GlyphProps = {
  size?: number;
  strokeWidth?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  className?: string;
};

// Glyphs lucide has no close match for, drawn with the mockup's own paths (24×24,
// stroked like lucide so Icon treats them alike).
function glyph(draw: () => ReactNode) {
  return function Glyph({ size = 24, strokeWidth = 1.75, color = "currentColor", style, className }: GlyphProps) {
    return (
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        // Forwarded like lucide does: Icon's colour class (as className, or as the style
        // cssInterop makes of it) is what `currentColor` reads. Dropped, it read black.
        style={style}
        className={className}
        aria-hidden
      >
        {draw()}
      </Svg>
    );
  };
}

export const SkinGlyph = glyph(() => <Path d="M12 3.5c3 3.7 6 7.1 6 10.6a6 6 0 0 1-12 0c0-3.5 3-6.9 6-10.6z" />);
export const RoutineGlyph = glyph(() => <Path d="M4 7h16M4 12h16M4 17h9" />);
export const ChatGlyph = glyph(() => (
  <Path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" />
));
export const UserGlyph = glyph(() => (
  <>
    <Circle cx="12" cy="8.5" r="3.5" />
    <Path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" />
  </>
));
export const RetryGlyph = glyph(() => (
  <>
    <Path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
    <Path d="M19.5 4.5V9H15" />
  </>
));
