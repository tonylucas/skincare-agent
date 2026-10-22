// Per-icon imports: Metro does not tree-shake the lucide barrel.
import Calendar from "lucide-react-native/icons/calendar";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import Eye from "lucide-react-native/icons/eye";
import Flask from "lucide-react-native/icons/flask-conical";
import Grip from "lucide-react-native/icons/grip-vertical";
import EyeOff from "lucide-react-native/icons/eye-off";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import Info from "lucide-react-native/icons/info";
import Mail from "lucide-react-native/icons/mail";
import Moon from "lucide-react-native/icons/moon";
import Package from "lucide-react-native/icons/package";
import Pause from "lucide-react-native/icons/pause";
import Plus from "lucide-react-native/icons/plus";
import Search from "lucide-react-native/icons/search";
import ShieldPlus from "lucide-react-native/icons/shield-plus";
import Sliders from "lucide-react-native/icons/sliders-horizontal";
import Sparkles from "lucide-react-native/icons/sparkles";
import Smartphone from "lucide-react-native/icons/smartphone";
import Sun from "lucide-react-native/icons/sun";
import Trash from "lucide-react-native/icons/trash";
import X from "lucide-react-native/icons/x";
import type { LucideProps } from "lucide-react-native";
import { cssInterop } from "nativewind";
import type { ComponentType } from "react";

import { ChatGlyph, RetryGlyph, RoutineGlyph, SkinGlyph, UserGlyph } from "./mockupIcons";

// The mockup's own drawing where lucide differs visibly (tab bar, account, retry),
// otherwise the closest lucide glyph.
const ICONS = {
  sun: Sun,
  moon: Moon,
  skin: SkinGlyph,
  routine: RoutineGlyph,
  chat: ChatGlyph,
  user: UserGlyph,
  retry: RetryGlyph,
  back: ChevronLeft,
  forward: ChevronRight,
  down: ChevronDown,
  up: ChevronUp,
  plus: Plus,
  history: History,
  info: Info,
  close: X,
  search: Search,
  help: CircleHelp,
  check: Check,
  calendar: Calendar,
  doctor: ShieldPlus,
  eye: Eye,
  eyeOff: EyeOff,
  mail: Mail,
  grip: Grip,
  flask: Flask,
  trash: Trash,
  pause: Pause,
  box: Package,
  sliders: Sliders,
  phone: Smartphone,
  sparkles: Sparkles,
};

// Lets `className="text-accent"` set the stroke colour, on native as on web.
for (const icon of Object.values(ICONS) as ComponentType<LucideProps>[]) {
  cssInterop(icon, { className: { target: "style", nativeStyleToProp: { color: true } } });
}

export type IconName = keyof typeof ICONS;

type IconProps = { name: IconName; size?: number; className?: string };

/** Decorative icon (stroke 1.75 as in the mockup): the control around it carries the label. */
export function Icon({ name, size = 24, className = "text-ink" }: IconProps) {
  const Glyph = ICONS[name] as ComponentType<LucideProps & { className?: string }>;
  return <Glyph size={size} strokeWidth={1.75} className={className} aria-hidden />;
}
