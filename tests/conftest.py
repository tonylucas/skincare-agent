"""Test doubles. Everything the app persists goes through `Database`, so faking that one
object replaces Supabase entirely — no network, no local Postgres, no service key."""

from __future__ import annotations

import pytest

from skincare.supa import DAILY_ANALYSES, DAILY_CHAT_MESSAGES


class FakeDatabase:
    """In-memory stand-in for `skincare.supa.Database`, one per test."""

    def __init__(self) -> None:
        self.store: dict | None = None
        self.products: dict[str, dict] = {}
        self.aliases: dict[str, str] = {}
        self.used = {"analyses": 0, "chat_messages": 0}
        self.service_exhausted = False  # stands for the service-wide daily ceiling
        self.deleted = False

    refresh_token = "jeton-de-test"

    def read_store(self) -> dict | None:
        return self.store

    def write_store(self, data: dict) -> None:
        self.store = data

    def product(self, key: str) -> dict | None:
        row = self.products.get(key)
        return row["info"] if row else None

    def product_names(self) -> list[tuple[str, str]]:
        return [(key, row["name"]) for key, row in self.products.items()]

    def add_product(self, key: str, name: str, info: dict) -> None:
        self.products.setdefault(key, {"name": name, "info": info})

    def alias(self, key: str) -> str | None:
        return self.aliases.get(key)

    def add_alias(self, key: str, canonical: str) -> None:
        self.aliases.setdefault(key, canonical)

    def consume(self, kind: str) -> str:
        ceiling = DAILY_ANALYSES if kind == "analyses" else DAILY_CHAT_MESSAGES
        if self.used[kind] >= ceiling:
            return "user"
        if self.service_exhausted:
            return "global"
        self.used[kind] += 1
        return "ok"

    def usage_today(self) -> dict:
        return dict(self.used)

    def delete_account(self) -> None:
        self.deleted = True


@pytest.fixture
def db() -> FakeDatabase:
    return FakeDatabase()


@pytest.fixture(autouse=True)
def no_browser_cookie(monkeypatch):
    """Without a secret the app keeps no cookie, which is what the tests want: the fake
    database is injected straight into the session."""
    monkeypatch.setenv("SKINCARE_COOKIE_SECRET", "")


@pytest.fixture(autouse=True)
def tracing_off(monkeypatch):
    """Empty (not absent): load_dotenv() only fills variables that are missing, so this
    keeps a developer's real .env keys from sending test runs to Langfuse."""
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "")
