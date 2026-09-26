"""Test doubles. Everything the app persists goes through `Database`, so faking that one
object replaces Supabase entirely — no network, no local Postgres, no service key."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

import pytest


class FakeDatabase:
    """In-memory stand-in for `skincare.supa.Database`, one per test."""

    def __init__(self) -> None:
        self.store: dict | None = None
        self.products: dict[str, dict] = {}
        self.aliases: dict[str, str] = {}
        self.used = {"analyses": 0, "chat_messages": 0}
        self.service_exhausted = False  # stands for the service-wide daily ceiling
        self.ceilings = {"analyses": 5, "chat_messages": 30}
        self.granted = {"analyses": 0, "chat_messages": 0}
        self.jobs: list[dict] = []

    def detached(self) -> FakeDatabase:
        return self

    def read_store(self) -> dict | None:
        return self.store

    def write_store(self, data: dict) -> None:
        self.store = data

    def start_job(self, kind: str, routine_version: int) -> dict | None:
        """Same refusal as the partial unique index: one running job per account."""
        if any(job["status"] == "running" for job in self.jobs):
            return None
        job = {
            "id": str(uuid.uuid4()),
            "kind": kind,
            "status": "running",
            "routine_version": routine_version,
            "error": None,
            "analysis_created_at": None,
            "created_at": datetime.now(UTC),
            "finished_at": None,
        }
        self.jobs.append(job)
        return dict(job)

    def _end_job(self, job_id: str, **fields) -> None:
        job = next(job for job in self.jobs if job["id"] == job_id)
        if job["status"] == "running":  # same guard as the real update
            job.update(fields, finished_at=datetime.now(UTC))

    def finish_job(self, job_id: str, analysis_created_at: datetime) -> None:
        self._end_job(job_id, status="done", analysis_created_at=analysis_created_at)

    def fail_job(self, job_id: str, error: str) -> None:
        self._end_job(job_id, status="failed", error=error)

    def fail_stale_jobs(self, before: datetime, error: str) -> bool:
        stale = [j for j in self.jobs if j["status"] == "running" and j["created_at"] < before]
        for job in stale:
            self._end_job(job["id"], status="failed", error=error)
        return bool(stale)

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
        """Same order as the SQL: the day's quota, then the credits, then the service."""
        if self.used[kind] < self.ceilings[kind]:
            source = "used"
        elif self.granted[kind] > 0:
            source = "granted"
        else:
            return "user"
        if self.service_exhausted:
            return "global"
        if source == "used":
            self.used[kind] += 1
        else:
            self.granted[kind] -= 1
        return "ok"

    def limits(self) -> dict[str, int]:
        return dict(self.ceilings)


@pytest.fixture
def db() -> FakeDatabase:
    return FakeDatabase()


@pytest.fixture(autouse=True)
def tracing_off(monkeypatch):
    """Empty (not absent): load_dotenv() only fills variables that are missing, so this
    keeps a developer's real .env keys from sending test runs to Langfuse."""
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "")
