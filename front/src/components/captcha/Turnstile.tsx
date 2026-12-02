import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { WebView } from "react-native-webview";

import { TURNSTILE_SCRIPT, type TurnstileHandle, type TurnstileProps } from "./types";

// The page's origin is the hostname the widget is registered for.
const BASE_URL = "https://skincare-ai.fly.dev";

const page = (siteKey: string) => `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<script src="${TURNSTILE_SCRIPT}"></script></head>
<body style="margin:0;background:transparent"><div id="w"></div><script>
function post(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
var id = null;
function run() {
  if (!window.turnstile) return setTimeout(run, 50);
  if (id === null) {
    id = turnstile.render("#w", {
      sitekey: ${JSON.stringify(siteKey)}, execution: "execute", appearance: "interaction-only",
      callback: function (t) { post({ token: t }); },
      "error-callback": function (c) { post({ error: String(c) }); },
      "before-interactive-callback": function () { post({ show: true }); },
      "after-interactive-callback": function () { post({ show: false }); }
    });
  } else turnstile.reset(id);
  turnstile.execute(id);
}
</script></body></html>`;

/** Native side: the same widget in a WebView, shown only when Cloudflare needs a click. */
export const Turnstile = forwardRef<TurnstileHandle, TurnstileProps>(function Turnstile(
  { siteKey, onToken, onError },
  ref,
) {
  const view = useRef<WebView<object>>(null);
  const [shown, setShown] = useState(false);
  useImperativeHandle(ref, () => ({ run: () => view.current?.injectJavaScript("run(); true;") }));

  return (
    // <object>: react-native-webview 14 defaults the extra props to `undefined`, which makes
    // every prop `never`.
    <WebView<object>
      ref={view}
      source={{ html: page(siteKey), baseUrl: BASE_URL }}
      originWhitelist={["*"]}
      onMessage={(event) => {
        const message = JSON.parse(event.nativeEvent.data) as { token?: string; error?: string; show?: boolean };
        if (message.token) onToken(message.token);
        else if (message.error) onError(message.error);
        else setShown(!!message.show);
      }}
      style={{ position: "absolute", bottom: 96, alignSelf: "center", width: 300, height: 70, backgroundColor: "transparent", opacity: shown ? 1 : 0 }}
      pointerEvents={shown ? "auto" : "none"}
    />
  );
});
