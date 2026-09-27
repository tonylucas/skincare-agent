"""Test doubles. Everything the app persists goes through `Database`, so faking that one
object replaces Supabase entirely — no network, no local Postgres, no service key."""

from __future__ import annotations

import copy
import uuid
from datetime import UTC, datetime

import pytest


class FakeDatabase:
    """In-memory stand-in for `skincare.supa.Database`, one per test."""

    def __init__(self) -> None:
        # The account's tables, one list of rows each, as PostgREST returns them.
        self.profile: dict | None = None
        self.version_rows: list[dict] = []
        self.analysis_rows: list[dict] = []
        self.message_rows: list[dict] = []
        self.products: dict[str, dict] = {}
        self.owned: set[str] = set()
        self.product_keys: dict[str, str] = {}
        self.aliases: dict[str, str] = {}
        self.used = {"analyses": 0, "chat_messages": 0}
        self.service_exhausted = False  # stands for the service-wide daily ceiling
        self.ceilings = {"analyses": 5, "chat_messages": 30}
        self.granted = {"analyses": 0, "chat_messages": 0}
        self.jobs: list[dict] = []

    def detached(self) -> FakeDatabase:
        return self

    def read_profile(self) -> dict | None:
        return dict(self.profile) if self.profile else None

    def write_profile(self, symptoms: str, profile: str) -> None:
        self.profile = {"symptoms": symptoms, "profile": profile}

    def current_version(self) -> dict | None:
        adopted = [v for v in self.version_rows if v["adopted_at"] is not None]
        return copy.deepcopy(max(adopted, key=lambda v: v["adopted_at"])) if adopted else None

    def version(self, number: int) -> dict | None:
        return copy.deepcopy(self._live(number))

    def versions(self) -> list[dict]:
        return copy.deepcopy(self.version_rows)

    def save_version(self, items: list[dict], trial: bool = False) -> int:
        # Same as the SQL function: a saved version enters its products into the list.
        self.owned |= {item["name"] for item in items}
        number = len(self.version_rows) + 1
        now = datetime.now(UTC)
        self.version_rows.append(
            {
                "number": number,
                "created_at": now,
                "adopted_at": None if trial else now,
                "deleted_at": None,
                "routine_items": copy.deepcopy(items),
            }
        )
        return number

    def _live(self, number: int) -> dict | None:
        return next(
            (v for v in self.version_rows if v["number"] == number and not v["deleted_at"]), None
        )

    def adopt_version(self, number: int) -> bool:
        row = self._live(number)
        if row:
            row["adopted_at"] = datetime.now(UTC)
        return row is not None

    def delete_trial(self, number: int) -> bool:
        row = self._live(number)
        if row and row["adopted_at"] is None:
            row["deleted_at"] = datetime.now(UTC)
            return True
        return False

    def rename_product(self, version: int, old: str, new: str) -> None:
        for row in self.version_rows:
            if row["number"] == version:
                items = row["routine_items"]
                taken = {(i["day"], i["moment"]) for i in items if i["name"] == new}
                items[:] = [
                    i for i in items if i["name"] != old or (i["day"], i["moment"]) not in taken
                ]
                for item in items:
                    if item["name"] == old:
                        item["name"] = new

    def own_product(self, name: str, key: str | None = None) -> None:
        self.owned.add(name)
        if key:
            self.product_keys[name] = key

    def disown_product(self, name: str) -> None:
        self.owned.discard(name)
        self.product_keys.pop(name, None)

    def insert_analysis(self, row: dict) -> str:
        # Same foreign key as the table: an analysis needs an existing version.
        assert any(v["number"] == row["routine_version"] for v in self.version_rows)
        stored = {**copy.deepcopy(row), "id": str(uuid.uuid4())}
        self.analysis_rows.append(stored)
        return stored["id"]

    def analyses(self, *, version=None, kind=None, limit=None) -> list[dict]:
        rows = [
            a
            for a in self.analysis_rows
            if (version is None or a["routine_version"] == version)
            and (kind is None or a["kind"] == kind)
        ]
        rows = sorted(rows, key=lambda a: a["created_at"], reverse=True)
        return copy.deepcopy(rows[:limit] if limit is not None else rows)

    def messages(self, version: int, limit: int | None = None) -> list[dict]:
        rows = [m for m in self.message_rows if m["routine_version"] == version]
        return copy.deepcopy(rows[-limit:] if limit is not None else rows)

    def add_messages(self, version: int, messages: list[tuple[str, str]]) -> None:
        at = datetime.now(UTC)
        for role, content in messages:
            self.message_rows.append(
                {"routine_version": version, "role": role, "content": content, "created_at": at}
            )

    def all_messages(self) -> list[dict]:
        return copy.deepcopy(self.message_rows)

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
            "analysis_id": None,
            "created_at": datetime.now(UTC),
            "finished_at": None,
        }
        self.jobs.append(job)
        return dict(job)

    def _end_job(self, job_id: str, **fields) -> None:
        job = next(job for job in self.jobs if job["id"] == job_id)
        if job["status"] == "running":  # same guard as the real update
            job.update(fields, finished_at=datetime.now(UTC))

    def finish_job(self, job_id: str, analysis_id: str) -> None:
        self._end_job(job_id, status="done", analysis_id=analysis_id)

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
