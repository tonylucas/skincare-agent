import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";

import { authErrorMessage } from "./authText";

jest.mock("expo-linking", () => ({ createURL: () => "app://" }));

test("authErrorMessage translates known codes and keeps the rest", () => {
  expect(authErrorMessage(new AuthApiError("Invalid login credentials", 400, "invalid_credentials"))).toBe(
    "E-mail ou mot de passe incorrect.",
  );
  expect(authErrorMessage(new AuthApiError("Something new", 400, "unknown_code"))).toBe("Something new");
  expect(authErrorMessage(new AuthRetryableFetchError("fetch failed", 0))).toMatch(/réseau/);
  expect(authErrorMessage(new Error("x"))).toMatch(/erreur/);
});
