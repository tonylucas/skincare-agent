import {
  addItem, baseOf, changedDays, addedFrom, dayTags, describeDay, describeException, exceptionOf, productChanges,
  removeItem, reorder, restoreItem, sameWeek, savedDay, setActive, settleDraft, toWeek, withRemoved, type Week,
} from "./routine";

const on = (name: string) => ({ name, active: true });

// The mockup's routine: Rétinol off on Tuesday, AHA on Tuesday only, a mask on Sunday.
function mockupWeek(): Week {
  let week = toWeek({});
  for (const name of ["Gel nettoyant doux", "Écran solaire SPF 50"]) week = addItem(week, "morning", name, "all");
  for (const name of ["Huile démaquillante", "Rétinol 0,2 %"]) week = addItem(week, "evening", name, "all");
  week = setActive(week, "evening", "Rétinol 0,2 %", false, "tuesday");
  week = addItem(week, "evening", "Exfoliant AHA 7 %", "tuesday");
  return addItem(week, "evening", "Masque à l’argile", "sunday");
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
    expect(describeDay(week, "tuesday")).toBe("Soir : + Exfoliant AHA 7 %, sans Rétinol 0,2 %");
    expect(describeDay(week, "monday")).toBe("");
  });

  it("lists a day's tags in its order", () => {
    expect(dayTags(week, "evening", "tuesday")).toEqual([
      { name: "Huile démaquillante", active: true, only: false, skipped: false, extra: false },
      { name: "Rétinol 0,2 %", active: false, only: false, skipped: true, extra: false },
      { name: "Exfoliant AHA 7 %", active: true, only: true, skipped: false, extra: true },
    ]);
  });

  it("reorders one day, or every day around what only a day has", () => {
    const tuesday = reorder(week, "evening", ["Exfoliant AHA 7 %", "Huile démaquillante", "Rétinol 0,2 %"], "tuesday");
    expect(tuesday.tuesday.evening.map((i) => i.name)).toEqual(["Exfoliant AHA 7 %", "Huile démaquillante", "Rétinol 0,2 %"]);
    expect(tuesday.monday).toEqual(week.monday);

    const swapped = reorder(week, "evening", ["Rétinol 0,2 %", "Huile démaquillante"], "all");
    expect(swapped.tuesday.evening.map((i) => i.name)).toEqual(["Rétinol 0,2 %", "Huile démaquillante", "Exfoliant AHA 7 %"]);
    expect(swapped.tuesday.evening[0].active).toBe(false);
    expect(baseOf(swapped, "evening").map((i) => i.name)).toEqual(["Rétinol 0,2 %", "Huile démaquillante"]);
  });

  it("counts a day in another order as a day that changes", () => {
    const monday = reorder(week, "morning", ["Écran solaire SPF 50", "Gel nettoyant doux"], "monday");
    expect(baseOf(monday, "morning").map((i) => i.name)).toEqual(["Gel nettoyant doux", "Écran solaire SPF 50"]);
    expect(describeException(exceptionOf(monday, "morning", "monday"))).toBe("dans un autre ordre");
    expect(describeDay(monday, "monday")).toBe("Matin : dans un autre ordre");
    expect(changedDays(monday)).toEqual(["monday", "tuesday", "sunday"]);
  });

  it("keeps an unsaved removal in place, struck out, and puts it back there", () => {
    const removed = removeItem(week, "evening", "Huile démaquillante", "all");
    const steps = withRemoved(baseOf(week, "evening"), baseOf(removed, "evening"));
    expect(steps.map((s) => [s.name, s.removed])).toEqual([["Huile démaquillante", true], ["Rétinol 0,2 %", false]]);
    expect(restoreItem(removed, week, "evening", "Huile démaquillante", "all")).toEqual(week);
  });

  it("badges what a trial adds, not what it moves or disables", () => {
    const from = [on("A"), on("B"), on("C")];
    expect([...addedFrom(from, [on("A"), on("C"), on("B")])]).toEqual([]);
    expect([...addedFrom(from, [on("A"), { name: "B", active: false }, on("C"), on("D")])]).toEqual(["D"]);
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

test("savedDay says today, yesterday or the date", () => {
  const now = new Date(2026, 9, 17, 12);
  expect(savedDay(new Date(2026, 9, 17, 0, 5).toISOString(), now)).toBe("aujourd’hui");
  expect(savedDay(new Date(2026, 9, 16, 23).toISOString(), now)).toBe("hier");
  expect(savedDay(new Date(2026, 8, 24, 12).toISOString(), now)).toBe("le 24 sept.");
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

test("counts the products a save adds and removes, not the ones it moves or reorders", () => {
  const base = mockupWeek();
  let week = addItem(base, "morning", "Sérum", "all");
  week = addItem(week, "evening", "Gel nettoyant doux", "all");
  week = removeItem(week, "evening", "Masque à l’argile", "sunday");
  week = reorder(week, "morning", ["Écran solaire SPF 50", "Sérum", "Gel nettoyant doux"], "all");
  expect(productChanges(base, week)).toEqual({ added: 1, removed: 1 });
  expect(productChanges(base, base)).toEqual({ added: 0, removed: 0 });
});
