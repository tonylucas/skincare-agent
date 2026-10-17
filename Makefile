.PHONY: install api test test-db lint format db types deploy deploy-front

install:
	uv sync

api:
	uv run uvicorn skincare.api:app --reload

test:
	uv run pytest -q

# Against the local stack (`supabase start`): RLS and grants in SQL (pgTAP), then the
# Account contract on supa.Database, which keeps the tests' FakeDatabase true. Pending
# migrations first, or the tests run against a stale schema.
test-db:
	supabase migration up --local
	supabase test db
	uv run pytest -q -m db

lint:
	uv run ruff check .

format:
	uv run ruff format .

db:
	supabase db push

# The front's TypeScript types, generated rather than written: the API's from its OpenAPI
# schema (exported without a running server), the tables' from the linked Supabase project.
types:
	uv run python -c 'import json; from skincare.api import app; print(json.dumps(app.openapi()))' > front/openapi.json
	cd front && npx openapi-typescript openapi.json -o src/api/schema.d.ts && rm openapi.json
	supabase gen types typescript --linked --schema public > front/src/lib/database.types.ts

# One machine: a second one doubles the bill without adding anything a single user
# notices at this traffic.
deploy:
	fly deploy --ha=false

# The web front, its own Fly app (front/fly.toml): the EXPO_PUBLIC_* are baked in at build.
deploy-front:
	cd front && fly deploy --ha=false
