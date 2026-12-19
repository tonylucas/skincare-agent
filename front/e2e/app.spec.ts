import { expect, test } from "@playwright/test";

import { callApi, createMember, openAs } from "./local";

// Each test on its own fresh account: no order between them, no shared state.

test("signing in opens the home screen", async ({ page }) => {
  const member = await createMember();
  // Without a session the app opens on an anonymous one: sign-in is one screen away.
  await page.goto("/sign-in");
  await page.getByRole("textbox", { name: "E-mail" }).fill(member.email);
  await page.getByRole("textbox", { name: "Mot de passe" }).fill(member.password);
  await page.getByRole("button", { name: "Me connecter" }).click();

  await expect(page.getByRole("tab", { name: "Ma peau" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter mes produits" })).toBeVisible();
  await page.getByRole("button", { name: "Compte" }).click();
  await expect(page.getByText("Connexion : e•••@example.com")).toBeVisible();
});

test("a product added to the routine is still there after a reload", async ({ page }) => {
  await openAs(page, await createMember(), "/routine");
  await page.getByRole("button", { name: "Ajouter mes produits du matin" }).click();
  await page.getByLabel("Nom du produit").fill("Gel nettoyant doux");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter au matin" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("button", { name: "Enregistrer" })).toBeHidden();

  await page.reload();
  await expect(page.getByText("Gel nettoyant doux")).toBeVisible();
});

test("a product typed into the unsaved routine is offered again for another moment", async ({ page }) => {
  await openAs(page, await createMember(), "/routine");
  await page.getByRole("button", { name: "Ajouter mes produits du matin" }).click();
  await page.getByLabel("Nom du produit").fill("Gel nettoyant doux");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter au matin" }).click();

  // Not saved yet: the draft alone holds it.
  await page.getByRole("button", { name: "Ajouter un produit au soir" }).click();
  await page.getByLabel("Nom du produit").fill("gel");
  await expect(page.getByRole("button", { name: /^Choisir Gel nettoyant doux/ })).toBeVisible();
});

test("a routine saved once something is observed offers the analysis right away", async ({ page }) => {
  const member = await createMember();
  await callApi(member, "PUT", "/context", { symptoms: "Peau qui tiraille le soir." });
  await openAs(page, member, "/routine");
  await page.getByRole("button", { name: "Ajouter mes produits du matin" }).click();
  await page.getByLabel("Nom du produit").fill("Gel nettoyant doux");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter au matin" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();

  await expect(page.getByRole("dialog", { name: "Routine enregistrée" })).toBeVisible();
});

test("an analysis shows its result and spends one of the day's analyses", async ({ page }) => {
  const member = await createMember();
  await callApi(member, "PUT", "/context", { symptoms: "Peau qui tiraille le soir." });
  await callApi(member, "PUT", "/routine", {
    days: { monday: { morning: [{ name: "Gel nettoyant doux" }] } },
    based_on: null,
  });
  await openAs(page, member, "/account");
  const before = await page.getByText(/^\d+ sur \d+ restantes?$/).first().textContent();
  const [remaining, limit] = (before ?? "").match(/\d+/g)!.map(Number);

  await page.getByRole("link", { name: "Ma peau" }).click();
  await page.getByRole("button", { name: "Analyser ma peau" }).click();
  // The fake model's frozen verdict (LLM_PROVIDER=fake, src/skincare/llm.py).
  await expect(page.getByRole("heading", { name: "Une routine douce, à garder." })).toBeVisible();
  await expect(page.getByText("Routine bien tolérée, seulement un confort à ajouter.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Note 7 sur 10" })).toBeVisible();

  await page.goto("/account");
  await expect(page.getByText(`${remaining - 1} sur ${limit} restante`, { exact: false })).toBeVisible();
});

test("one person never sees another's routine", async ({ page }) => {
  const other = await createMember();
  await callApi(other, "PUT", "/routine", {
    days: { monday: { morning: [{ name: "Sérum de quelqu’un d’autre" }] } },
    based_on: null,
  });

  await openAs(page, await createMember(), "/routine");
  await expect(page.getByRole("button", { name: "Ajouter mes produits du matin" })).toBeVisible();
  await expect(page.getByText("Sérum de quelqu’un d’autre")).toHaveCount(0);
});

test("a field's placeholder never looks like typed text", async ({ page }) => {
  await openAs(page, await createMember(), "/routine");
  await page.getByRole("button", { name: "Ajouter mes produits du matin" }).click();
  const field = page.getByLabel("Nom du produit");
  await expect(field).toBeVisible();
  const colors = await field.evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el, "::placeholder").color]);
  expect(colors[1]).not.toBe(colors[0]);
});
