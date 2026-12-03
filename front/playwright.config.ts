import { defineConfig, devices } from "@playwright/test";

// The E2E: the web export in a phone-sized Chromium, against the API and the local Supabase
// started by e2e/stack.sh (`make e2e`). Ports apart from the dev ones (8081, 8000).
// The one place for the ports: stack.sh gets them through `env`, the helpers import them.
export const API_PORT = 8100;
export const WEB_PORT = 8180;
const portsEnv = { E2E_API_PORT: String(API_PORT), E2E_WEB_PORT: String(WEB_PORT) };
const ci = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  // A flaky test is fixed or removed, never retried into green.
  retries: 0,
  forbidOnly: ci,
  // One local stack, rate limits per IP on its auth: one browser at a time.
  workers: 1,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: "fr-FR",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // A mobile app, served on the web for now: a phone's viewport, touch and user agent,
  // on Chromium (Pixel 7 is a Chromium descriptor).
  projects: [{ name: "mobile", use: { ...devices["Pixel 7"] } }],
  webServer: [
    {
      command: "sh e2e/stack.sh api",
      url: `http://localhost:${API_PORT}/health`,
      env: portsEnv,
      reuseExistingServer: !ci,
      timeout: 120_000,
    },
    {
      command: "sh e2e/stack.sh web",
      url: `http://localhost:${WEB_PORT}`,
      env: portsEnv,
      reuseExistingServer: !ci,
      // The web export: seconds on a warm bundler cache, 2 min 30 from nothing on the CI
      // (a new lockfile: e2e.yml keeps the cache between runs).
      timeout: 300_000,
      // SIGTERM reaches `docker run`, which stops its nginx container; Playwright's default
      // SIGKILL would leave it running on the port.
      gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    },
  ],
});
