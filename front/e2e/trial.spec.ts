import { expect, test, type Page } from "@playwright/test";

import { analyseSymptoms, callApi, createMember, openAs } from "./local";

const EVERY_DAY = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** A member whose everyday routine holds one morning product, already analysed, on the trial
 * screen with an evening product added. */
async function openTrialWithAddedProduct(page: Page) {
  const member = await createMember();
  await callApi(member, "PUT", "/routine", {
    days: Object.fromEntries(EVERY_DAY.map((day) => [day, { morning: [{ name: "Gel nettoyant doux" }] }])),
    based_on: null,
  });
  await analyseSymptoms(member);
  await openAs(page, member, "/routine");
  await page.getByRole("button", { name: "Essayer un changement" }).click();
  await expect(page.getByText("Essai — ta routine actuelle ne change pas")).toBeVisible();
  await page.getByRole("button", { name: "Ajouter un produit au soir" }).click();
  await page.getByLabel("Nom du produit").fill("Crème de nuit");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter au soir" }).click();
  await expect(page.getByText("Crème de nuit")).toBeVisible();
}

test("a trial compared then adopted becomes the routine", async ({ page }) => {
  await openTrialWithAddedProduct(page);

  await page.getByRole("button", { name: "Comparer" }).click();
  // The fake model's frozen verdict (LLM_PROVIDER=fake, src/skincare/llm.py). The run is
  // server-side, the first one after the API starts can outlast the default 5 s.
  await expect(page.getByRole("heading", { name: "Une routine douce, à garder." })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Adopter" }).click();

  await expect(page.getByText("C’est ta nouvelle routine. La V1 reste dans ton historique.")).toBeVisible();
  await expect(page.getByText("Gel nettoyant doux")).toBeVisible();
  await expect(page.getByText("Crème de nuit")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Crème de nuit")).toBeVisible();
});

test("leaving a changed trial asks first and leaves the routine as it was", async ({ page }) => {
  await openTrialWithAddedProduct(page);

  await page.getByRole("link", { name: "Routine" }).click();
  await expect(page.getByText("Quitter l’essai ?")).toBeVisible();
  await page.getByRole("button", { name: "Quitter sans garder" }).click();

  await expect(page.getByRole("button", { name: "Essayer un changement" })).toBeVisible();
  await expect(page.getByText("Gel nettoyant doux")).toBeVisible();
  await expect(page.getByText("Crème de nuit")).toHaveCount(0);
});
