"""Test doubles. Everything the app persists goes through `Account`, so an in-memory
adapter of it replaces Supabase entirely — no network, no local Postgres, no service key."""

from __future__ import annotations

import os
import uuid
from datetime import UTC, date, datetime

import pytest

# Before the app is imported: its sentry_sdk.init would read the DSN of .env, and every
# refusal a test provokes would reach Sentry. load_dotenv never overrides a set variable.
os.environ["SENTRY_DSN"] = ""
# Same for the chat's checkpointer: with the .env URL, starting the app opens a Postgres
# pool, and a test fails whenever the local Supabase stack is down. Tests stay off network.
os.environ["SUPABASE_DB_URL"] = ""

from skincare.account import Account, names_in
from skincare.models import (
    Analysis,
    AnalysisJob,
    DayRoutine,
    Language,
    RoutineVersion,
)


class FakeDatabase(Account):
    """In-memory adapter of `Account`, one per test. It keeps models, never rows: only the
    rules the database itself enforces (a constraint, an SQL function) are copied here,
    and `test_account_contract.py` checks each copy against the real one."""

    def __init__(self) -> None:
        self.user_id = "user-1"
        self.symptoms, self.profile, self.concerns = "", "", []
        # An adult: the tests of the age gate set their own.
        self.born: date | None = date(1990, 5, 17)
        self.stored_versions: list[RoutineVersion] = []
        self.stored_analyses: dict[str, Analysis] = {}  # by id, in insertion order
        self.products: dict[str, dict] = {}
        self.owned: set[str] = set()
        self.product_keys: dict[str, str] = {}
        self.aliases: dict[str, str] = {}
        self.used = {"analyses": 0, "chat_messages": 0, "chat_suggestions": 0}
        self.service_exhausted = False  # stands for the service-wide daily ceiling
        self.ceilings = {"analyses": 5, "chat_messages": 10, "chat_suggestions": 20}
        self.granted = {"analyses": 0, "chat_messages": 0, "chat_suggestions": 0}
        self.jobs: list[AnalysisJob] = []
        self.booked: dict[str, str] = {}  # job id -> "used" or "granted": quota_source
        self.refunds = 0
        self.chat_refunds = 0
        self.health_consent = True
        self.deleted = False
        self.language = "fr-FR"

    def detached(self) -> FakeDatabase:
        return self

    def write_language(self, language: Language) -> None:
        self.language = language

    def context(self) -> tuple[str, str, list[str]]:
        return self.symptoms, self.profile, list(self.concerns)

    def write_context(self, symptoms: str, profile: str, concerns: list[str] = ()) -> None:
        self.symptoms, self.profile, self.concerns = symptoms, profile, list(concerns)

    def birth_date(self) -> date | None:
        return self.born

    def write_birth_date(self, born: date) -> None:
        # Same as the table's trigger: set once.
        assert self.born is None, "birth_date is set once"
        self.born = born

    def current_version(self) -> RoutineVersion | None:
        adopted = [v for v in self.stored_versions if v.adopted_at is not None]
        return max(adopted, key=lambda v: v.adopted_at).model_copy(deep=True) if adopted else None

    def version(self, number: int) -> RoutineVersion | None:
        live = self._live(number)
        return live.model_copy(deep=True) if live else None

    def versions(self) -> list[RoutineVersion]:
        return [v.model_copy(deep=True) for v in self.stored_versions]

    def insert_version(self, days: dict[str, DayRoutine], trial: bool) -> int:
        # Same as the SQL function: a saved version enters its products into the list.
        self.owned |= names_in(days)
        now = datetime.now(UTC)
        version = RoutineVersion(
            version=len(self.stored_versions) + 1,
            created_at=now,
            adopted_at=None if trial else now,
            days={day: routine.model_copy(deep=True) for day, routine in days.items()},
        )
        self.stored_versions.append(version)
        return version.version

    def _live(self, number: int) -> RoutineVersion | None:
        return next(
            (v for v in self.stored_versions if v.version == number and not v.deleted_at), None
        )

    def adopt_version(self, number: int) -> bool:
        version = self._live(number)
        if version:
            version.adopted_at = datetime.now(UTC)
        return version is not None

    def delete_trial(self, number: int) -> bool:
        version = self._live(number)
        if version and version.adopted_at is None:
            version.deleted_at = datetime.now(UTC)
            return True
        return False

    def rename_product(self, version: int, old: str, new: str) -> None:
        for stored in self.stored_versions:
            if stored.version == version:
                stored.rename(old, new)
        if old != new:
            self.disown_product(old)
            self.owned.add(new)

    def remove_product(self, version: int, name: str) -> None:
        for stored in self.stored_versions:
            if stored.version == version:
                for routine in stored.days.values():
                    routine.morning = [i for i in routine.morning if i.name != name]
                    routine.evening = [i for i in routine.evening if i.name != name]
        self.disown_product(name)

    def own_product(self, name: str, key: str | None = None) -> None:
        # Same foreign key as the table: a link needs the sheet in the shared cache.
        assert key is None or key in self.products
        self.owned.add(name)
        if key:
            self.product_keys[name] = key

    def disown_product(self, name: str) -> None:
        self.owned.discard(name)
        self.product_keys.pop(name, None)

    def owned_products(self) -> dict[str, str | None]:
        return {name: self.product_keys.get(name) for name in self.owned}

    def owned_sheets(self) -> list[tuple[str, dict | None]]:
        # ponytail: by name, the fake keeps no creation time; Supabase gives newest first.
        return [
            (name, self.product(self.product_keys.get(name, ""))) for name in sorted(self.owned)
        ]

    def delete(self) -> None:
        self.deleted = True

    def insert_analysis(self, analysis: Analysis) -> str:
        # Same foreign key as the table: an analysis needs an existing version.
        assert any(v.version == analysis.routine_version for v in self.stored_versions)
        analysis_id = str(uuid.uuid4())
        self.stored_analyses[analysis_id] = analysis.model_copy(deep=True)
        return analysis_id

    def analyses(self, *, version=None, kind=None, limit=None) -> list[Analysis]:
        found = [
            a.model_copy(deep=True)
            for a in self.stored_analyses.values()
            if (version is None or a.routine_version == version)
            and (kind is None or a.kind == kind)
        ]
        found.sort(key=lambda a: a.created_at, reverse=True)
        return found[:limit] if limit is not None else found

    def latest_analysis_id(self) -> str | None:
        found = max(self.stored_analyses.items(), key=lambda item: item[1].created_at, default=None)
        return found and found[0]

    def start_job(self, kind: str, routine_version: int) -> dict | None:
        """Same refusal as the partial unique index: one running or paused job per account."""
        if any(job.status in ("running", "paused") for job in self.jobs):
            return None
        job = AnalysisJob(
            id=str(uuid.uuid4()),
            kind=kind,
            status="running",
            routine_version=routine_version,
            error=None,
            refusal=None,
            refunded_at=None,
            analysis_id=None,
            created_at=datetime.now(UTC),
            started_at=datetime.now(UTC),
            finished_at=None,
            stage=0,
            products_done=0,
            products_total=0,
            pending_products=[],
            renames_left=2,  # the column's default
        )
        self.jobs.append(job)
        return job.model_copy()

    def _end_job(self, job_id: str, **fields) -> None:
        job = next(job for job in self.jobs if job.id == job_id)
        if job.status == "running":  # same guard as the real update
            for name, value in {**fields, "finished_at": datetime.now(UTC)}.items():
                setattr(job, name, value)

    def progress_job(self, job_id: str, progress: dict) -> None:
        job = next(job for job in self.jobs if job.id == job_id)
        if job.status == "running":
            for name, value in progress.items():
                setattr(job, name, value)

    def finish_job(self, job_id: str, analysis_id: str) -> None:
        self._end_job(job_id, status="done", analysis_id=analysis_id)

    def fail_job(self, job_id: str, error: str, refusal: str | None = None) -> None:
        self._end_job(job_id, status="failed", error=error, refusal=refusal)

    def fail_stale_jobs(self, before: datetime, error: str) -> list[str]:
        stale = [j for j in self.jobs if j.status == "running" and j.started_at < before]
        for job in stale:
            self._end_job(job.id, status="failed", error=error)
        return [job.id for job in stale]

    def job(self, job_id: str) -> AnalysisJob | None:
        job = next((job for job in self.jobs if job.id == job_id), None)
        return job.model_copy(deep=True) if job else None

    def pause_job(self, job_id: str, products) -> None:
        job = next(job for job in self.jobs if job.id == job_id)
        if job.status == "running":
            job.status, job.pending_products = "paused", list(products)

    def resume_job(self, job_id: str, renames_left: int) -> AnalysisJob | None:
        job = next((job for job in self.jobs if job.id == job_id), None)
        if job is None or job.status != "paused":
            return None
        assert renames_left >= 0, "the column's check"
        job.renames_left = renames_left
        job.status, job.started_at, job.pending_products = "running", datetime.now(UTC), []
        job.stage = job.products_done = job.products_total = 0
        return job.model_copy(deep=True)

    def abandon_jobs(self, job_id: str | None = None) -> None:
        for job in self.jobs:
            if job.status == "paused" and job_id in (None, job.id):
                job.status, job.finished_at = "abandoned", datetime.now(UTC)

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
        # Like the SQL: an analysis unit is recorded on the running job.
        running = [job.id for job in self.jobs if job.status == "running"]
        if kind == "analyses" and running:
            self.booked[running[0]] = source
        return "ok"

    def refund(self, job_id: str) -> None:
        """Same guards as refund_quota: a failed job, once, 3 a day (one day here)."""
        job = next(job for job in self.jobs if job.id == job_id)
        if job.status == "failed" and job_id in self.booked and self.refunds < 3:
            self.refunds += 1
            job.refunded_at = datetime.now(UTC)
            if self.booked.pop(job_id) == "used":
                self.used["analyses"] -= 1
            else:
                self.granted["analyses"] += 1

    def refund_message(self) -> None:
        """Same guards as refund_chat_message: one booked today, 3 a day (one day here)."""
        if self.used["chat_messages"] > 0 and self.chat_refunds < 3:
            self.used["chat_messages"] -= 1
            self.chat_refunds += 1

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


@pytest.fixture(autouse=True)
def fresh_chat_history(monkeypatch):
    """The chat's checkpointer in memory, empty for each test, as the API without a database."""
    from langgraph.checkpoint.memory import InMemorySaver

    from skincare.chat import store

    monkeypatch.setattr(store, "saver", InMemorySaver())
