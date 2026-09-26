import { Text as NativeText, type TextProps as NativeTextProps } from "react-native";

type Variant = "display" | "title" | "head" | "body" | "callout" | "cap";
type Tone = "ink" | "ink2" | "ink3" | "accent" | "none";

const TONES: Record<Tone, string> = {
  ink: "text-ink",
  ink2: "text-ink2",
  ink3: "text-ink3",
  accent: "text-accent",
  none: "",
};
// Literal class names: Tailwind only emits the classes it can read in the source.
const VARIANTS: Record<Variant, string> = {
  display: "t-display",
  title: "t-title",
  head: "t-head",
  body: "t-body",
  callout: "t-callout",
  cap: "t-cap",
};
const HEADINGS: Variant[] = ["display", "title", "head"];

export type TextProps = NativeTextProps & {
  /** The mockup's type scale (.t-display … .t-cap). */
  variant?: Variant;
  /** Colour; "none" leaves it to className (inside bands, buttons…). Cap defaults to ink2. */
  tone?: Tone;
  /** The mockup's .strong. */
  strong?: boolean;
  className?: string;
};

export function Text({ variant = "body", tone, strong, className = "", ...props }: TextProps) {
  const color = TONES[tone ?? (variant === "cap" ? "ink2" : "ink")];
  return (
    <NativeText
      accessibilityRole={HEADINGS.includes(variant) ? "header" : undefined}
      className={`${VARIANTS[variant]} ${color} ${strong ? "font-sans-semibold" : ""} ${className}`}
      {...props}
    />
  );
}
