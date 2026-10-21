/** @type {import('tailwindcss').Config} */
const token = (name) => `var(--${name})`;
const names = [
  "bg", "surface", "sunken", "ink", "ink2", "ink3", "line", "accent", "accent-soft", "on-ink",
  "night", "night-ink", "night-line", "dawn", "dawn-ink", "low", "low-soft", "mid", "mid-soft",
  "high", "high-soft", "scrim", "dawn-tag", "dawn-tag-ink", "night-tag",
];

module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  presets: [require("nativewind/preset")],
  // "class" lets the Account toggle force a scheme; the dark tokens live under .dark:root.
  darkMode: "class",
  // Tailwind's preflight is unlayered, so it beat CopilotKit's layered styles (the chat's
  // send button came out transparent). CopilotKit scopes its own reset to [data-copilotkit].
  corePlugins: { preflight: false },
  theme: {
    extend: {
      colors: Object.fromEntries(names.map((n) => [n, token(n)])),
      // Static weights only: the mockup's 550 maps to 500, 620 and 650 map to 600.
      fontFamily: {
        sans: ["BricolageGrotesque_400Regular"],
        "sans-medium": ["BricolageGrotesque_500Medium"],
        "sans-semibold": ["BricolageGrotesque_600SemiBold"],
        "sans-bold": ["BricolageGrotesque_700Bold"],
        // The mockup's titles (font-stretch 75%, weight 650): a static instance cut from the
        // variable font, since React Native cannot set a width axis.
        display: ["BricolageGrotesque_650Condensed"],
      },
    },
  },
  plugins: [],
};
