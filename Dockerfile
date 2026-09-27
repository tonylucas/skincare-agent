FROM python:3.12-slim

# Same uv as the one that wrote uv.lock, pinned: `uv sync --locked` refuses to run if the
# lock does not match pyproject.toml, which is the point.
COPY --from=ghcr.io/astral-sh/uv:0.12.13 /uv /bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Dependencies first, in their own layer: a code change does not reinstall them.
COPY pyproject.toml uv.lock README.md ./
RUN uv sync --locked --no-dev --no-install-project

COPY src ./src
RUN uv sync --locked --no-dev

# Nothing here needs root.
RUN useradd --create-home app
USER app

EXPOSE 8000
CMD ["/app/.venv/bin/uvicorn", "skincare.api:app", "--host=0.0.0.0", "--port=8000"]
