#!/bin/sh
# The app on a fully local stack, for the E2E (Playwright's webServer) and for anyone who
# wants to open it in a browser: `sh e2e/stack.sh api` and `sh e2e/stack.sh web`, from
# front/, the local Supabase running (`supabase start`). Fake model, local keys only (the
# well-known demo keys of `supabase status`): no secret, no external network.
set -eu
cd "$(dirname "$0")/../.."

API_PORT=${E2E_API_PORT:-8100}
WEB_PORT=${E2E_WEB_PORT:-8180}
# Stops here, with Supabase's own message, when the local stack is down (a failing command
# substitution inside eval would not stop `set -e`).
stack_env=$(supabase status -o env) || { echo "run supabase start first" >&2; exit 1; }
eval "$stack_env"

case "${1:-}" in
api)
  # Pending local migrations first, or the API runs against a stale schema.
  supabase migration up --local
  # No .env read at all: its real keys (Azure, Langfuse, Sentry) stay out of this process.
  exec env PYTHON_DOTENV_DISABLED=1 LLM_PROVIDER=fake SKINCARE_PAUSED=0 \
    SUPABASE_URL="$API_URL" SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" \
    SUPABASE_SECRET_KEY="$SECRET_KEY" SKINCARE_CORS_ORIGINS="http://localhost:$WEB_PORT" \
    uv run uvicorn skincare.api:app --port "$API_PORT"
  ;;
web)
  cd front
  # EXPO_NO_DOTENV: front/.env (the real project) never reaches this bundle. No Turnstile
  # key: the local stack checks no captcha. No --clear: the bundler cache follows the
  # EXPO_PUBLIC_* values (measured on SDK 58), and a warm one exports in 6 s instead of 48.
  EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL="$API_URL" \
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" \
    EXPO_PUBLIC_API_URL="http://localhost:$API_PORT" \
    npx expo export -p web --output-dir dist-e2e
  # Should a cache ever serve another build's values, the bundle would call that build's
  # servers (the real project): stop before any test runs.
  for local_url in "$API_URL" "http://localhost:$API_PORT"; do
    grep -rqF "$local_url" dist-e2e/_expo || {
      echo "dist-e2e does not call $local_url: stale bundler cache, run npx expo export --clear" >&2
      exit 1
    }
  done
  # Served by production's nginx (front/Dockerfile's image, front/nginx.conf): any path
  # falls back to index.html, so /routine reloads and the e-mail link to /link-account
  # land. A container left by a killed run would hold the port: removed first.
  docker rm -f skincare-e2e-web >/dev/null 2>&1 || true
  exec docker run --rm --name skincare-e2e-web -p "$WEB_PORT:8080" \
    -v "$PWD/dist-e2e:/usr/share/nginx/html:ro" \
    -v "$PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro" \
    nginx:1.29-alpine
  ;;
*)
  echo "usage: $0 api|web" >&2
  exit 2
  ;;
esac
