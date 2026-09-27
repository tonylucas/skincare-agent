import type { Analysis, DayRoutine, RoutineVersion, StoredAnalysis } from "@/api/types";

// The rows the front reads from Supabase, mapped to the API's models so screens keep one
// shape. Labels (`level`, `when`, `status_label`) are already in the rows: never recomputed.

export type ItemRow = { day: string; moment: string; position: number; name: string; active: boolean };
export type VersionRow = {
  number: number;
  created_at: string;
  adopted_at: string | null;
  routine_items: ItemRow[];
};

/** A version and its tag rows as the API's RoutineVersion (7 days, tags in order). */
export function versionFromRow(row: VersionRow): RoutineVersion {
  const days: Record<string, DayRoutine> = {};
  for (const item of [...row.routine_items].sort((a, b) => a.position - b.position)) {
    const day = (days[item.day] ??= { morning: [], evening: [] });
    (item.moment === "morning" ? day.morning! : day.evening!).push({ name: item.name, active: item.active });
  }
  return { version: row.number, created_at: row.created_at, adopted_at: row.adopted_at, days };
}

/** An `analyses` row: its columns, plus the `result` document (or its selected parts). */
export function analysisFromRow(row: Record<string, unknown>): StoredAnalysis {
  const { result, user_id: _user, ...columns } = row;
  return { ...(columns as Omit<StoredAnalysis, keyof Analysis>), ...((result ?? {}) as object) } as StoredAnalysis;
}
