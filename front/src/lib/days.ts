import type { Day } from "@/api/types";
import i18n from "@/i18n";

const day = (key: Day) => ({
  day: key,
  /** "L", as the mockup's day selector shows it; read at call time, in the app's language. */
  get letter() {
    return i18n.t(`common.days.${key}.letter`);
  },
  /** "lundi". */
  get name() {
    return i18n.t(`common.days.${key}.name`);
  },
});

// Week order. The labels are getters: translated when read, never at module load.
export const DAYS: readonly { day: Day; letter: string; name: string }[] = (
  ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const
).map(day);
