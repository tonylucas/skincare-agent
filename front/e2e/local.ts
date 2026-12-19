import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { expect, type Page } from "@playwright/test";

import { API_PORT } from "../playwright.config";

// The local stack's URL and keys (the well-known demo keys), as e2e/stack.sh reads them.
// stderr is captured, not shown: execSync puts it in the error when the stack is down.
const stack = Object.fromEntries(
  execSync("supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    .split("\n")
    .map((line) => line.match(/^(\w+)="?(.*?)"?$/))
    .filter((match) => match !== null)
    .map((match) => [match[1], match[2]]),
);
const SUPABASE_URL: string = stack.API_URL;
const API_URL = `http://localhost:${API_PORT}`;
// Where supabase-js keeps the session (AsyncStorage is localStorage on the web).
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;

export type Member = {
  email: string;
  password: string;
  session: { access_token: string; refresh_token: string; user: { id: string } };
};

async function call(url: string, init: RequestInit & { key?: string; token?: string }) {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.key ? { apikey: init.key } : {}),
      Authorization: `Bearer ${init.token ?? init.key}`,
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${url}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}

/** A fresh adult account with the health-data consent, created with the local secret key,
 * and its session. */
export async function createMember(): Promise<Member> {
  const email = `e2e-${randomUUID()}@example.com`;
  const password = `pw-${randomUUID()}`;
  await call(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    key: stack.SECRET_KEY,
    body: JSON.stringify({
      email,
      password,
      email_confirm: true,
      user_metadata: { health_data_consent_at: new Date().toISOString() },
    }),
  });
  const session = await call(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    key: stack.PUBLISHABLE_KEY,
    body: JSON.stringify({ email, password }),
  });
  await callApi({ session } as Member, "PUT", "/account/birth-date", { birth_date: "1990-01-01" });
  return { email, password, session };
}

/** A request to the local API as `member`, for what a test only needs as a starting point. */
export function callApi(member: Member, method: string, path: string, body?: unknown) {
  return call(`${API_URL}${path}`, { method, token: member.session.access_token, body: JSON.stringify(body) });
}

/** Open the app already signed in as `member`: its session where supabase-js keeps it,
 * before the app's first script runs. */
export async function openAs(page: Page, member: Member, path = "/") {
  await page.addInitScript(([key, value]) => window.localStorage.setItem(key, value), [SESSION_KEY, JSON.stringify(member.session)]);
  await page.goto(path);
}

/** The user the page's session belongs to, anonymous or not; undefined without one. */
export async function sessionUser(page: Page): Promise<{ id: string; is_anonymous: boolean; user_metadata?: Record<string, unknown> } | undefined> {
  const stored = await page.evaluate((key) => window.localStorage.getItem(key), SESSION_KEY);
  return stored ? JSON.parse(stored).user : undefined;
}

/** The link of the last e-mail sent to `email`, as the local stack's Mailpit caught it: its
 * path and query only, the page's own origin standing in for the stack's `site_url`. */
export async function linkMailedTo(email: string): Promise<string> {
  let html = "";
  await expect
    .poll(async () => {
      const found = await call(`${stack.MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, {});
      const id = found.messages[0]?.ID;
      html = id ? (await call(`${stack.MAILPIT_URL}/api/v1/message/${id}`, {})).HTML : "";
      return html;
    }, { message: `no e-mail to ${email} in Mailpit` })
    .not.toBe("");
  const link = new URL(html.match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&"));
  return `${link.pathname}${link.search}`;
}

/** A first symptoms analysis for `member`, run to its end: a trial is only compared after one. */
export async function analyseSymptoms(member: Member) {
  await callApi(member, "PUT", "/context", { symptoms: "Peau qui tiraille le soir." });
  await callApi(member, "POST", "/analyses", { kind: "symptoms", after: null });
  await expect
    .poll(
      async () =>
        (await call(`${SUPABASE_URL}/rest/v1/analyses?select=id`, {
          key: stack.PUBLISHABLE_KEY,
          token: member.session.access_token,
        })).length,
      { message: "the symptoms analysis never finished" },
    )
    .toBe(1);
}
