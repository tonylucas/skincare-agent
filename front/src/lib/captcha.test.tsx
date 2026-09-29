import { act, render } from "@testing-library/react-native";

import { CAPTCHA_TIMEOUT, CaptchaProvider, useCaptcha } from "./captcha";

// The widget stands in for Cloudflare: each run() hands out the next token.
const mockRuns: number[] = [];
const mockProps: { onToken?: (t: string) => void; onError?: (c: string) => void } = {};
jest.mock("@/components/captcha/Turnstile", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  return {
    Turnstile: forwardRef(function Fake(p: typeof mockProps, ref: unknown) {
      Object.assign(mockProps, p);
      useImperativeHandle(ref, () => ({ run: () => mockRuns.push(1) }));
      return null;
    }),
  };
});
jest.mock("./env", () => ({ env: {} }));

async function solver(siteKey?: string) {
  let solve!: () => Promise<string | undefined>;
  function Grab() {
    solve = useCaptcha();
    return null;
  }
  await render(
    <CaptchaProvider siteKey={siteKey}>
      <Grab />
    </CaptchaProvider>,
  );
  return solve;
}

beforeEach(() => {
  mockRuns.length = 0;
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

test("without a site key there is no token to ask for", async () => {
  await expect((await solver())()).resolves.toBeUndefined();
});

test("concurrent calls get one token each, in order", async () => {
  const solve = await solver("key");
  const first = solve();
  const second = solve();
  expect(mockRuns).toHaveLength(1); // the second waits: a token is single-use
  await act(async () => mockProps.onToken!("t1"));
  expect(mockRuns).toHaveLength(2);
  await act(async () => mockProps.onToken!("t2"));
  await expect(first).resolves.toBe("t1");
  await expect(second).resolves.toBe("t2");
});

test("a widget error or silence rejects instead of hanging", async () => {
  const solve = await solver("key");
  const failed = expect(solve()).rejects.toThrow("captcha 110200");
  await act(async () => mockProps.onError!("110200"));
  await failed;

  const silent = expect(solve()).rejects.toThrow("captcha timeout");
  await act(async () => jest.advanceTimersByTime(CAPTCHA_TIMEOUT));
  await silent;
});
