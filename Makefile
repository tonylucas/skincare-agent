.PHONY: install run test lint format db deploy

install:
	uv sync

run:
	STREAMLIT_CLIENT_SHOW_ERROR_DETAILS=full uv run streamlit run src/skincare/app.py

test:
	uv run pytest -q

lint:
	uv run ruff check .

format:
	uv run ruff format .

db:
	supabase db push

# One machine: Streamlit keeps sessions in memory, and a second one doubles the bill
# without adding anything a single user notices.
deploy:
	fly deploy --ha=false
