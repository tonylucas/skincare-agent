import { expect, test } from "@playwright/test";

import { sessionUser } from "./local";

test.describe("a phone set to British English", () => {
  // The app speaks the closest language it has: US English.
  test.use({ locale: "en-GB" });

  test("opens the app in English and keeps the language picked on the account", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Add my products" })).toBeVisible();
    // Kept on the anonymous account from its first session: the e-mails read it.
    expect((await sessionUser(page))?.user_metadata?.language).toBe("en-US");

    await page.getByRole("button", { name: "Account" }).click();
    await page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "Français" }).click();
    await expect(page.getByRole("radiogroup", { name: "Langue" })).toBeVisible();

    // The account's choice wins over the device's, after a reload too.
    await page.reload();
    await expect(page.getByRole("radiogroup", { name: "Langue" })).toBeVisible();
    expect((await sessionUser(page))?.user_metadata?.language).toBe("fr-FR");
  });
});

test.describe("a phone set to European Portuguese", () => {
  // Portuguese from Portugal finds Brazilian Portuguese, the only Portuguese the app has.
  test.use({ locale: "pt-PT" });

  test("opens the app in Brazilian Portuguese", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Adicionar meus produtos" })).toBeVisible();
    expect((await sessionUser(page))?.user_metadata?.language).toBe("pt-BR");
  });
});
