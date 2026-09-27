import { daysText, groupProducts, usesOf } from "./products";
import { addItem, setActive, toWeek } from "./routine";

let routine = toWeek({});
for (const name of ["Gel", "SPF"]) routine = addItem(routine, "morning", name, "all");
routine = addItem(routine, "evening", "Gel", "all");
routine = addItem(routine, "evening", "Rétinol", "all");
routine = setActive(routine, "evening", "Gel", false, "tuesday");
const trial = addItem(routine, "evening", "Azélaïque", "all");
const sources = [
  { version: 6, trial: false, week: routine },
  { version: 8, trial: true, week: trial },
];

test("a product's uses: moment, step among what is applied, days", () => {
  const gel = usesOf("Gel", sources.slice(0, 1));
  expect(gel.map((u) => [u.moment, u.step, u.days.length])).toEqual([["morning", 1, 7], ["evening", 1, 7]]);
  // Tuesday evening, Gel is off: Rétinol is still step 2 on the first day, Monday.
  expect(usesOf("Rétinol", sources.slice(0, 1))[0].step).toBe(2);
});

test("the list groups the routine, the trials only, and the rest", () => {
  const groups = groupProducts(["Masque", "Gel"], sources);
  expect(groups.routine.map((p) => p.name)).toEqual(["Gel", "SPF", "Rétinol"]);
  expect(groups.trialOnly.map((p) => p.name)).toEqual(["Azélaïque"]);
  expect(groups.unused.map((p) => p.name)).toEqual(["Masque"]);
});

test("days read as a phrase", () => {
  expect(daysText(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"])).toBe("chaque jour");
  expect(daysText(["monday", "wednesday", "thursday", "friday", "saturday", "sunday"])).toBe("sauf mardi");
  expect(daysText(["tuesday", "friday"])).toBe("mardi, vendredi");
});
