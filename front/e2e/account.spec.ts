import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { createMember, linkMailedTo, sessionUser } from "./local";

/** What a visitor without an account enters before analysing: a product, then what they observe. */
async function fillAsVisitor(page: Page) {
  // No session: the app opens on an anonymous one.
  await page.goto("/");
  await page.getByRole("button", { name: "Ajouter mes produits" }).click();
  await page.getByRole("button", { name: "Ajouter mes produits du matin" }).click();
  await page.getByLabel("Nom du produit").fill("Gel nettoyant doux");
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter au matin" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("button", { name: "Enregistrer" })).toBeHidden();

  await page.getByRole("tab", { name: "Ma peau" }).click();
  await page.getByRole("button", { name: "Décrire : Ce que tu observes" }).click();
  await page.getByRole("textbox", { name: "Autre chose à ajouter ?" }).fill("Peau qui tiraille le soir.");
  await page.getByRole("textbox", { name: "Profil de peau · facultatif" }).fill("Peau sèche, rougit au froid");
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("button", { name: "Modifier : Ce que tu observes" })).toBeVisible();
  // The routine was saved before anything was observed: its offer to analyse is not
  // held for later, to pop over Ma peau now.
  await expect(page.getByRole("dialog", { name: "Routine enregistrée" })).toHaveCount(0);
}

test("a visitor creates an account and keeps everything entered before", async ({ page }) => {
  await fillAsVisitor(page);
  const visitor = await sessionUser(page);
  expect(visitor?.is_anonymous).toBe(true);

  // Analysing needs an account: the app asks for one instead.
  await page.getByRole("button", { name: "Analyser ma peau" }).click();
  await expect(page.getByText("Ton produit, ta routine et ton profil sont enregistrés.", { exact: false })).toBeVisible();
  const email = `e2e-${randomUUID()}@example.com`;
  await page.getByRole("textbox", { name: "Ton e-mail" }).fill(email);
  await page.getByRole("textbox", { name: "Jour de naissance" }).fill("01");
  await page.getByRole("textbox", { name: "Mois de naissance" }).fill("01");
  await page.getByRole("textbox", { name: "Année de naissance" }).fill("1990");
  await page.getByRole("button", { name: "Recevoir le lien" }).click();
  await expect(page.getByText("Confirme ton adresse e-mail.")).toBeVisible();

  // The real confirmation e-mail, opened in the same browser.
  await page.goto(await linkMailedTo(email));
  await expect(page.getByText("Adresse confirmée.")).toBeVisible();
  await page.getByRole("textbox", { name: "Mot de passe" }).fill(`pw-${randomUUID()}`);
  await page.getByRole("button", { name: "Enregistrer mon mot de passe" }).click();

  // The same user, now with an account, and nothing lost.
  await expect(page.getByRole("button", { name: "Modifier : Ce que tu observes" })).toBeVisible();
  expect(await sessionUser(page)).toMatchObject({ id: visitor!.id, is_anonymous: false });
  await page.getByRole("button", { name: "Modifier : Ce que tu observes" }).click();
  await expect(page.getByRole("textbox", { name: "Autre chose à ajouter ?" })).toHaveValue("Peau qui tiraille le soir.");
  await expect(page.getByRole("textbox", { name: "Profil de peau · facultatif" })).toHaveValue("Peau sèche, rougit au froid");
  // A long sheet keeps its head, and « Fermer », on a phone screen.
  const close = page.getByRole("dialog", { name: "Modifier ce que tu observes" }).getByRole("button", { name: "Fermer" });
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.click();
  // The reloaded app reads all of it back from the account.
  await page.reload();
  await page.getByRole("tab", { name: "Routine" }).click();
  await expect(page.getByText("Gel nettoyant doux")).toBeVisible();

  await page.getByRole("tab", { name: "Ma peau" }).click();
  await page.getByRole("button", { name: "Analyser ma peau" }).click();
  // The fake model's frozen verdict (LLM_PROVIDER=fake, src/skincare/llm.py). The run is
  // server-side, the first one after the API starts can outlast the default 5 s.
  await expect(page.getByRole("heading", { name: "Une routine douce, à garder." })).toBeVisible({ timeout: 30_000 });
});

test("a visitor whose e-mail has an account signs in and keeps what they entered", async ({ page }) => {
  const member = await createMember();
  await fillAsVisitor(page);

  await page.getByRole("button", { name: "Analyser ma peau" }).click();
  await page.getByRole("textbox", { name: "Ton e-mail" }).fill(member.email);
  await page.getByRole("textbox", { name: "Jour de naissance" }).fill("01");
  await page.getByRole("textbox", { name: "Mois de naissance" }).fill("01");
  await page.getByRole("textbox", { name: "Année de naissance" }).fill("1990");
  await page.getByRole("button", { name: "Recevoir le lien" }).click();
  await expect(page.getByText("Un compte existe déjà avec cette adresse.")).toBeVisible();

  await page.getByRole("button", { name: "J’ai déjà un compte" }).click();
  // Navigation lands after the next render: until then, « Ton e-mail » above also matches.
  await expect(page.getByRole("heading", { name: "Content de te revoir." })).toBeVisible();
  await page.getByRole("textbox", { name: "E-mail" }).fill(member.email);
  await page.getByRole("textbox", { name: "Mot de passe" }).fill(member.password);
  await page.getByRole("button", { name: "Me connecter" }).click();

  // The account had nothing: the visitor's routine and what they observe join it.
  await expect(page.getByRole("button", { name: "Modifier : Ce que tu observes" })).toBeVisible();
  await page.getByRole("tab", { name: "Routine" }).click();
  await expect(page.getByText("Gel nettoyant doux")).toBeVisible();
});
