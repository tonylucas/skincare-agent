.PHONY: install api copilot web test db-local test-db e2e eval eval-produits eval-chat lint format db types deploy deploy-front deploy-copilot

install:
	uv sync
	cd copilot && SCARF_ANALYTICS=false npm ci
	cd front && npm ci

api:
	uv run uvicorn skincare.api.app:app --reload

# The CopilotKit runtime between the front and the API (copilot/, Node 22): port 4000,
# calls `make api` on 127.0.0.1:8000, accepts the Expo web origin (localhost:8081).
copilot:
	cd copilot && (test -d node_modules || SCARF_ANALYTICS=false npm ci) && COPILOTKIT_TELEMETRY_DISABLED=true node server.mjs

# The Expo web front on localhost:8081, against `make api` and `make copilot`.
web:
	cd front && npm run web

test:
	uv run pytest -q

# This checkout's pending migrations on the local stack (`supabase start`). The local
# database is shared by the worktrees, and another branch's migration in it makes
# `migration up` refuse to run even with nothing to apply: it only runs when one of this
# branch's is missing. With both at once, it still refuses: hence the hint.
db-local:
	@migrations=$$(supabase migration list --output-format json) && \
	foreign=$$(echo "$$migrations" | jq -r '[.migrations[] | select(.local == "") | .remote] | join(", ")') && \
	if [ -n "$$foreign" ]; then echo "Base locale : migrations d'une autre branche laissées en place ($$foreign)."; fi && \
	if echo "$$migrations" | jq -e 'any(.migrations[]; .remote == "")' >/dev/null; then \
	  supabase migration up || { echo "Base locale à remettre sur cette branche : supabase db reset (efface ses données)." >&2; exit 1; }; \
	fi

# Against the local stack: RLS and grants in SQL (pgTAP), then the Account contract on
# supa.Database, which keeps the tests' FakeDatabase true. Pending migrations first, or
# the tests run against a stale schema.
test-db: db-local
	supabase test db
	uv run pytest -q -m db

# The Playwright journeys in a phone-sized Chromium: the web export, the API on a fake
# model (LLM_PROVIDER=fake) and the local stack (`supabase start`), no secret, no external
# network. The servers come from front/e2e/stack.sh (front/playwright.config.ts).
e2e:
	cd front && npx playwright test

# The agent on the golden dataset of Langfuse: real model, production prompts, so network
# and Azure costs. Before changing a model, a prompt or the result's schema. See evals/run.py.
eval:
	uv run python -m evals.run

# The product research on its own dataset: real web searches, see evals/products.py.
eval-produits:
	uv run python -m evals.products

# The chat on its own dataset: one question per frozen analysis, real model, see evals/chat.py.
eval-chat:
	uv run python -m evals.chat


lint:
	uv run ruff check .

# Lint fixes first (unused imports removed, imports sorted per [tool.ruff.lint.isort]),
# then the layout. Only safe fixes: the unsafe ones change behavior.
format:
	uv run ruff check --fix .
	uv run ruff format .

db:
	supabase db push --remote

# The front's TypeScript types, generated rather than written: the API's from its OpenAPI
# schema (exported without a running server), the tables' from the linked Supabase project.
types:
	uv run python -c 'import json; from skincare.api.app import app; print(json.dumps(app.openapi()))' > front/openapi.json
	cd front && npx openapi-typescript openapi.json -o src/api/schema.d.ts && rm openapi.json
	supabase gen types typescript --linked --schema public > front/src/lib/database.types.ts

# One machine: a second one doubles the bill without adding anything a single user
# notices at this traffic. RELEASE (the version tag, set by deploy.yml) tags Sentry errors
# and Langfuse traces: both SDKs read these variables on their own.
deploy:
	flyctl deploy --ha=false $(if $(RELEASE),--env SENTRY_RELEASE=$(RELEASE) --env LANGFUSE_RELEASE=$(RELEASE))

# The web front, its own Fly app (front/fly.toml): the EXPO_PUBLIC_* are baked in at build.
deploy-front:
	cd front && flyctl deploy --ha=false

# The CopilotKit runtime, its own Fly app (copilot/fly.toml), one machine: see the file.
deploy-copilot:
	cd copilot && flyctl deploy --ha=false
