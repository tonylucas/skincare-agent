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
# An empty host binds every interface, IPv4 and IPv6: the public edge arrives over IPv4,
# the CopilotKit runtime (copilot/) over Fly's private network, IPv6 only. Not `::`:
# asyncio sets IPV6_V6ONLY on it, and IPv4 is then refused.
CMD ["/app/.venv/bin/uvicorn", "skincare.api.app:app", "--host=", "--port=8000"]
