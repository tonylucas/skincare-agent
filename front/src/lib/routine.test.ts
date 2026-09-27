import type { Day } from "@/api/types";

import { DAYS } from "./days";
import {
  MOMENTS, addItem, baseOf, changedDays, dayTags, describeException, exceptionOf, rebuildWeek, removeItem,
  sameWeek, savedAgo, setActive, settleDraft, toWeek, type Moment, type Week,
} from "./routine";

const on = (name: string) => ({ name, active: true });
const WEEK_DAYS = DAYS.map((d) => d.day);

// The mockup's routine: Rétinol off on Tuesday, AHA on Tuesday only, a mask on Sunday.
function mockupWeek(): Week {
  let week = toWeek({});
  for (const name of ["Gel nettoyant doux", "Écran solaire SPF 50"]) week = addItem(week, "morning", name, "all");
  for (const name of ["Huile démaquillante", "Rétinol 0,2 %"]) week = addItem(week, "evening", name, "all");
  week = setActive(week, "evening", "Rétinol 0,2 %", false, "tuesday");
  week = addItem(week, "evening", "Exfoliant AHA 7 %", "tuesday");
  return addItem(week, "evening", "Masque à l’argile", "sunday");
}

function derive(week: Week) {
  const base = { morning: baseOf(week, "morning"), evening: baseOf(week, "evening") };
  const exceptions = Object.fromEntries(
    WEEK_DAYS.map((day) => [day, Object.fromEntries(MOMENTS.map((m) => [m, exceptionOf(week, m, day)]))]),
  ) as Record<Day, Record<Moment, ReturnType<typeof exceptionOf>>>;
  return { base, exceptions };
}

describe("routine derivation", () => {
  const week = mockupWeek();

  it("keeps a product disabled on one day in the base", () => {
    expect(baseOf(week, "evening")).toEqual([on("Huile démaquillante"), on("Rétinol 0,2 %")]);
    expect(baseOf(week, "morning").map((i) => i.name)).toEqual(["Gel nettoyant doux", "Écran solaire SPF 50"]);
  });

  it("describes each day's exceptions", () => {
    expect(describeException(exceptionOf(week, "evening", "tuesday"))).toBe(
      "+ Exfoliant AHA 7 %, sans Rétinol 0,2 %",
    );
    expect(describeException(exceptionOf(week, "evening", "sunday"))).toBe("+ Masque à l’argile");
    expect(describeException(exceptionOf(week, "evening", "monday"))).toBe("");
    expect(changedDays(week)).toEqual(["tuesday", "sunday"]);
  });

  it("lists a day's tags, base first", () => {
    expect(dayTags(week, "evening", "tuesday")).toEqual([
      { name: "Huile démaquillante", active: true, only: false },
      { name: "Rétinol 0,2 %", active: false, only: false },
      { name: "Exfoliant AHA 7 %", active: true, only: true },
    ]);
  });

  it("round-trips base + exceptions to the same week", () => {
    const { base, exceptions } = derive(week);
    expect(rebuildWeek(base, exceptions)).toEqual(week);
    expect(derive(rebuildWeek(base, exceptions))).toEqual(derive(week));
  });

  it("undoes edits with their inverse", () => {
    const off = setActive(week, "evening", "Rétinol 0,2 %", true, "tuesday");
    expect(changedDays(off)).toEqual(["tuesday", "sunday"]);
    expect(setActive(off, "evening", "Rétinol 0,2 %", false, "tuesday")).toEqual(week);
    expect(removeItem(addItem(week, "morning", "Sérum", "all"), "morning", "Sérum", "all")).toEqual(week);
    expect(removeItem(week, "evening", "Masque à l’argile", "sunday")["sunday"].evening).toHaveLength(2);
  });

  it("fills missing days", () => {
    expect(toWeek({ monday: { morning: [on("A")] } }).sunday).toEqual({ morning: [], evening: [] });
  });
});

describe("sameWeek", () => {
  const week = mockupWeek();
  it("compares the full week, active flags and order included", () => {
    expect(sameWeek(week, toWeek(JSON.parse(JSON.stringify(week))))).toBe(true);
    expect(sameWeek(week, removeItem(addItem(week, "morning", "Sérum", "all"), "morning", "Sérum", "all"))).toBe(true);
    expect(sameWeek(week, setActive(week, "evening", "Rétinol 0,2 %", true, "tuesday"))).toBe(false);
    const swapped = toWeek(week);
    swapped.monday.morning.reverse();
    expect(sameWeek(week, swapped)).toBe(false);
    expect(sameWeek(week, addItem(week, "morning", "Sérum", "sunday"))).toBe(false);
  });
});

describe("savedAgo", () => {
  const now = Date.parse("2026-09-26T12:00:00Z");
  it("speaks French", () => {
    expect(savedAgo("2026-09-26T11:58:00Z", now)).toBe("il y a 2 min");
    expect(savedAgo("2026-09-26T09:00:00Z", now)).toBe("il y a 3 h");
    expect(savedAgo("2026-09-24T12:00:00Z", now)).toBe("il y a 2 jours");
  });
});

test("a draft follows the renames an analysis replays on its version", () => {
  const base = mockupWeek();
  const week = addItem(base, "morning", "Sérum", "all");
  const renamed = toWeek(
    JSON.parse(JSON.stringify(base).replaceAll("Rétinol 0,2 %", "The Ordinary Retinol 0.2% in Squalane")),
  );
  const settled = settleDraft({ base, week }, renamed);
  expect(settled?.base).toBe(renamed);
  expect(sameWeek(settled!.week, addItem(renamed, "morning", "Sérum", "all"))).toBe(true);
});

test("a draft equal to the stored week is dropped, another change keeps it on its base", () => {
  const base = mockupWeek();
  const week = addItem(base, "morning", "Sérum", "all");
  const draft = { base, week };
  expect(settleDraft(draft, base)).toBe(draft);
  expect(settleDraft(draft, week)).toBeNull();
  expect(settleDraft(draft, removeItem(base, "evening", "Rétinol 0,2 %", "all"))).toBe(draft);
});
