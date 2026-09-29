export type TurnstileProps = {
  siteKey: string;
  onToken: (token: string) => void;
  onError: (code: string) => void;
};

/** Asks the widget for a fresh token: single-use, so each auth call gets its own. */
export type TurnstileHandle = { run: () => void };

export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
