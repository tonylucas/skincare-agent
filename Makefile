.PHONY: install api test lint format db types normalize-stores deploy

install:
	uv sync

api:
	uv run uvicorn skincare.api:app --reload

test:
	uv run pytest -q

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

# Once before the Expo front goes live: rewrites legacy store blobs in the current shape.
# Dry run by default; `make normalize-stores ARGS=--write` applies it.
normalize-stores:
	uv run python -m skincare.normalize_stores $(ARGS)

# One machine: a second one doubles the bill without adding anything a single user
# notices at this traffic.
deploy:
	fly deploy --ha=false
