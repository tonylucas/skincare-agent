import type { Day } from "@/api/types";

// Week order and French labels, as the mockup's day selector shows them.
export const DAYS: readonly { day: Day; letter: string; name: string }[] = [
  { day: "monday", letter: "L", name: "lundi" },
  { day: "tuesday", letter: "M", name: "mardi" },
  { day: "wednesday", letter: "M", name: "mercredi" },
  { day: "thursday", letter: "J", name: "jeudi" },
  { day: "friday", letter: "V", name: "vendredi" },
  { day: "saturday", letter: "S", name: "samedi" },
  { day: "sunday", letter: "D", name: "dimanche" },
];
