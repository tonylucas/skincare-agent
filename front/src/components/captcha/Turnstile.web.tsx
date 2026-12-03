import { forwardRef, useImperativeHandle, useRef } from "react";
import { View, type ViewInstance } from "react-native";

import { TURNSTILE_SCRIPT, type TurnstileHandle, type TurnstileProps } from "./types";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
  execute: (id: string) => void;
};

let script: Promise<TurnstileApi> | null = null;

function load(): Promise<TurnstileApi> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = TURNSTILE_SCRIPT;
    tag.async = true;
    tag.onload = () => resolve((window as unknown as { turnstile: TurnstileApi }).turnstile);
    tag.onerror = () => {
      script = null; // an ad blocker, offline: the next call tries again
      reject(new Error("turnstile script"));
    };
    document.head.appendChild(tag);
  });
  return script;
}

/** Web side: Cloudflare's script, rendered once and re-run for each token. */
export const Turnstile = forwardRef<TurnstileHandle, TurnstileProps>(function Turnstile(
  { siteKey, onToken, onError },
  ref,
) {
  const box = useRef<ViewInstance>(null);
  const id = useRef<string | null>(null);
  // The latest callbacks: the widget keeps the ones it was rendered with.
  const handlers = useRef({ onToken, onError });
  handlers.current = { onToken, onError };

  useImperativeHandle(ref, () => ({
    run: () => {
      load()
        .then((turnstile) => {
          if (id.current === null) {
            id.current = turnstile.render(box.current as unknown as HTMLElement, {
              sitekey: siteKey,
              execution: "execute",
              appearance: "interaction-only",
              callback: (token: string) => handlers.current.onToken(token),
              "error-callback": (code: string) => handlers.current.onError(String(code)),
            });
          } else turnstile.reset(id.current);
          turnstile.execute(id.current);
        })
        .catch(() => handlers.current.onError("script"));
    },
  }));

  // Empty until Cloudflare needs a click: only then does the checkbox show.
  return <View ref={box} className="absolute bottom-24 self-center" />;
});
