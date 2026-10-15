import { joinCity, splitCity } from "./profileCity";

test("the city round-trips through the stored profile", () => {
  const stored = joinCity(" 32 ans, peau mixte ", " Lyon ");
  expect(stored).toBe("32 ans, peau mixte\nVille : Lyon");
  expect(splitCity(stored)).toEqual({ profile: "32 ans, peau mixte", city: "Lyon" });
});

test("a city alone, or no city", () => {
  expect(splitCity(joinCity("", "Lille"))).toEqual({ profile: "", city: "Lille" });
  expect(joinCity("Peau sèche", "  ")).toBe("Peau sèche");
  expect(splitCity("Peau sèche\nclimat sec")).toEqual({ profile: "Peau sèche\nclimat sec", city: "" });
});
