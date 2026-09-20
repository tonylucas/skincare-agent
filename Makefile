.PHONY: install run test lint format db

install:
	uv sync

run:
	uv run streamlit run src/skincare/app.py

test:
	uv run pytest -q

lint:
	uv run ruff check .

format:
	uv run ruff format .

db:
	supabase db push
