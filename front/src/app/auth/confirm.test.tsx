import { AuthApiError } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import ConfirmLink from "./confirm";

// Lucide ships ESM that jest does not transform.
jest.mock("@/components/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/env", () => ({ env: { supabaseUrl: "http://auth.test", supabaseKey: "key" } }));
const mockReplace = jest.fn();
const mockParams: { token_hash?: string; type?: string } = {};
jest.mock("expo-router", () => ({
  router: { replace: (path: string) => mockReplace(path) },
  useLocalSearchParams: () => mockParams,
}));
const mockSession: { session: unknown } = { session: null };
jest.mock("@/lib/session", () => ({ useSession: () => mockSession }));
const mockSetSession = jest.fn();
jest.mock("@/lib/supabase", () => ({ supabase: { auth: { setSession: (s: unknown) => mockSetSession(s) } } }));
// The isolated client that spends the link's token.
const mockVerifyOtp = jest.fn();
jest.mock("@supabase/supabase-js", () => ({
  ...jest.requireActual("@supabase/supabase-js"),
  AuthClient: jest.fn(() => ({ verifyOtp: mockVerifyOtp })),
}));

const linked = { access_token: "a", refresh_token: "r", user: { id: "member", email: "membre@exemple.fr" } };

async function open(params: typeof mockParams, current: { user: { id: string } } | null) {
  Object.assign(mockParams, { token_hash: undefined, type: undefined }, params);
  mockSession.session = current;
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}>
        <ConfirmLink />
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
}

// The first render loads React Native's lazy modules: 1.2 s on a laptop, over the default
// 5 s on a loaded CI runner (measured on the PR's first run).
jest.setTimeout(20_000);

/** Waits until the button stops spinning: the mutation's last render lands inside the test. */
const settled = (label: string) =>
  waitFor(() => expect(screen.getByRole("button", { name: label }).props.accessibilityState.busy).toBe(false));

beforeEach(() => {
  jest.clearAllMocks();
  mockSetSession.mockResolvedValue({ error: null });
});

test("the token is spent on the press, not on load, then the e-mail change goes to the password", async () => {
  mockVerifyOtp.mockResolvedValue({ data: { session: linked }, error: null });
  await open({ token_hash: "hash", type: "email_change" }, { user: { id: "member" } });
  expect(mockVerifyOtp).not.toHaveBeenCalled();

  await fireEvent.press(await screen.findByRole("button", { name: "Confirmer mon adresse" }));

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/link-account"));
  expect(mockVerifyOtp).toHaveBeenCalledWith({ token_hash: "hash", type: "email_change" });
  expect(mockSetSession).toHaveBeenCalledWith(linked);
  await settled("Confirmer mon adresse");
});

test("another account's link asks before switching", async () => {
  mockVerifyOtp.mockResolvedValue({ data: { session: linked }, error: null });
  await open({ token_hash: "hash", type: "email" }, { user: { id: "guest" } });

  await fireEvent.press(await screen.findByRole("button", { name: "Confirmer mon adresse" }));

  expect(await screen.findByText(/Tu vas te connecter en tant que/)).toBeTruthy();
  expect(screen.getByText("membre@exemple.fr")).toBeTruthy();
  expect(mockSetSession).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Continuer avec ce compte" }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  expect(mockSetSession).toHaveBeenCalledWith(linked);
  await settled("Continuer avec ce compte");
});

test("a spent or expired link says so and offers a new one", async () => {
  mockVerifyOtp.mockResolvedValue({
    data: { session: null },
    error: new AuthApiError("Email link is invalid or has expired", 403, "otp_expired"),
  });
  await open({ token_hash: "hash", type: "email_change" }, { user: { id: "member" } });

  await fireEvent.press(await screen.findByRole("button", { name: "Confirmer mon adresse" }));

  expect(await screen.findByText(/Ce lien a expiré ou a déjà servi/)).toBeTruthy();
  expect(mockSetSession).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Demander un nouveau lien" }));
  expect(mockReplace).toHaveBeenCalledWith("/link-account");
});

test("a link without its token or with an unknown type is refused before any call", async () => {
  await open({ type: "recovery", token_hash: "hash" }, null);
  expect(await screen.findByText(/Ce lien est incomplet/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Confirmer mon adresse" })).toBeNull();
});
