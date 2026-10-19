"""Supabase access: one client per logged-in user, so RLS does the partitioning.

The client carries the user's JWT, so every query below is already restricted to that
user by the policies in `supabase/migrations`. Nothing here filters by `user_id` for
security — an application-side filter is a bug waiting to happen, not a boundary.

`Database` is the Supabase adapter of `account.Account`: a closed set of queries rather
than a raw client passed around, which keeps the SQL surface small enough to audit.

Writes are the exception: users only read. The product research cache is shared by every
account, so no user may write it; and the account's data (profile, routine versions,
analyses, chat, jobs) is written by the server only, because a front holding the user's
JWT could otherwise write any size of text into it and bypass the API's limits (the bill
follows). Both go through the secret key (`SUPABASE_SECRET_KEY`), which bypasses RLS:
every such write sets or filters on the `user_id` that Supabase auth returned, never on a
value the caller sends. That key exists server-side only (the API), never in a front. A
background analysis also reads through it (`Database.detached`), which is why the
account's reads filter on `user_id` too.

Rows never leave this module: the mapping functions below turn them into the domain
models and back, and the rest of the code only sees `Account`.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, date, datetime

from dotenv import load_dotenv
from supabase import Client, PostgrestAPIError, create_client

from skincare.account import Account
from skincare.models import (
    DAYS,
    MOMENTS,
    Analysis,
    AnalysisJob,
    ChatMessage,
    Conversation,
    DayRoutine,
    PendingProduct,
    RoutineVersion,
)

logger = logging.getLogger(__name__)


def _client() -> Client:
    load_dotenv()
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        raise RuntimeError(
            "Configuration manquante : renseigne SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY "
            "dans le fichier .env."
        )
    return create_client(url, key)


_secret: Client | None = None
_secret_missing_logged = False


def _secret_client() -> Client | None:
    """The RLS-bypassing client, for the server's writes only. None when unset."""
    global _secret, _secret_missing_logged
    if _secret is None:
        load_dotenv()
        url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SECRET_KEY")
        if not url or not key:
            if not _secret_missing_logged:
                logger.warning(
                    "SUPABASE_SECRET_KEY absente : le cache des produits ne se remplit pas."
                )
                _secret_missing_logged = True
            return None
        _secret = create_client(url, key)
    return _secret


def _writer() -> Client:
    client = _secret_client()
    if client is None:
        raise RuntimeError("SUPABASE_SECRET_KEY manquante : impossible d'enregistrer.")
    return client


def interrupt_running_jobs(error: str) -> None:
    """Fail every job still marked running, for every account: called at startup.

    A restart kills the background tasks, so any running row is an orphan that would keep
    its owner blocked by the one-running-job index.
    """
    # ponytail: right while the API runs on a single machine (fly.toml); with several,
    # one machine's startup would fail the others' live jobs: move to a real queue then.
    rows = (
        _writer()
        .table("analysis_jobs")
        .update({"status": "failed", "error": error, "finished_at": _now()})
        .eq("status", "running")
        .execute()
        .data
    )
    # Killed by our restart: their credits go back.
    for row in rows:
        try:
            _refund(row["id"])
        except Exception:
            logger.exception("Crédit de l'analyse non rendu.")


def _refund(job_id: str) -> None:
    # Once per job and only a failed one, see the SQL function.
    _writer().rpc("refund_quota", {"p_job_id": job_id}).execute()


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _fill_cache(table: str, row: dict) -> None:
    # The cache is an optimisation: a failed write must never break the analysis.
    try:
        client = _secret_client()
        if client is not None:
            client.table(table).upsert(
                row, on_conflict="normalized", ignore_duplicates=True
            ).execute()
    except Exception:
        logger.warning("Écriture du cache des produits impossible.", exc_info=True)


# -- rows <-> models ------------------------------------------------------------------
# Reads go through the views (`routine_weeks`, `analysis_results`), already in the models'
# shape; writes go to the tables. What an analysis shows in one piece and never changes afterwards: the `result` column.
# Everything else of Analysis is a column of its own.
RESULT_FIELDS = {
    *("products", "causes", "cause_reviews", "new_causes", "adjustments"),
    # A trial's comparison: `verdict` is computed, stored for the front like `level`.
    *("improvements", "before_score", "verdict"),
}


def items_of(days: dict[str, DayRoutine]) -> list[dict]:
    """The week as `routine_items` rows; `position` keeps the order of each moment."""
    return [
        {"day": day, "moment": moment, "position": i, "name": item.name, "active": item.active}
        for day in DAYS
        for moment in MOMENTS
        for i, item in enumerate(days.get(day, DayRoutine()).items(moment))
    ]


def version_of(row: dict) -> RoutineVersion:
    """A `routine_weeks` row: the view has already assembled the week."""
    return RoutineVersion.model_validate({**row, "version": row["number"]})


def analysis_row(analysis: Analysis) -> dict:
    """Columns plus `result`. Computed labels (`level`, `when`, `status_label`) are
    serialized with the data: the front reads them, it never recomputes them."""
    data = analysis.model_dump(mode="json")
    return {
        **{key: value for key, value in data.items() if key not in RESULT_FIELDS},
        "result": {key: data[key] for key in RESULT_FIELDS},
    }


def from_access_token(token: str) -> Database:
    """A user's session for an HTTP API that receives their access token (JWT).

    The token is checked by Supabase auth (raises if invalid or expired), then carried
    by every PostgREST request, table() and rpc() alike, so RLS applies to every read.
    """
    client = _client()
    response = client.auth.get_user(token)
    if response is None:
        raise ValueError("Missing access token.")
    client.postgrest.auth(token)
    db = Database(client, response.user.id)
    db.anonymous = bool(response.user.is_anonymous)
    db.health_consent = bool((response.user.user_metadata or {}).get("health_data_consent_at"))
    return db


class Database(Account):
    """Every read and write of one logged-in user, on Supabase."""

    def __init__(self, client: Client, user_id: str) -> None:
        self.client = client
        self.user_id = user_id

    def detached(self) -> Database:
        """Read through the secret key instead of the user's JWT, which may expire mid-run.

        Only reads that filter on `user_id` explicitly are safe on it, which every account
        read below does.
        """
        return Database(_writer(), self.user_id)

    def _mine(self, table: str, columns: str = "*"):
        # Redundant under RLS, but the only boundary on a detached() session.
        return self.client.table(table).select(columns).eq("user_id", self.user_id)

    # -- profile: the observed concerns and the two free texts --------------------
    def context(self) -> tuple[str, str, list[str]]:
        rows = self._mine("profiles", "symptoms, about, concerns").execute().data
        return (
            (rows[0]["symptoms"], rows[0]["about"], rows[0]["concerns"]) if rows else ("", "", [])
        )

    def write_context(self, symptoms: str, profile: str, concerns: list[str] = ()) -> None:
        _writer().table("profiles").upsert(
            {
                "user_id": self.user_id,
                "symptoms": symptoms,
                "about": profile,
                "concerns": list(concerns),
                "updated_at": _now(),
            },
            on_conflict="user_id",
        ).execute()

    def birth_date(self) -> date | None:
        rows = self._mine("profiles", "birth_date").execute().data
        return date.fromisoformat(rows[0]["birth_date"]) if rows and rows[0]["birth_date"] else None

    def write_birth_date(self, born: date) -> None:
        # Upserted alone: an existing profile keeps its texts, a new row takes the defaults.
        # The trigger refuses a second date, even one that races past set_birth_date's check.
        _writer().table("profiles").upsert(
            {"user_id": self.user_id, "birth_date": born.isoformat()}, on_conflict="user_id"
        ).execute()

    # -- routine versions, one row per product tag --------------------------------
    _VERSION = "number, created_at, adopted_at, deleted_at, days"

    def current_version(self) -> RoutineVersion | None:
        rows = (
            self._mine("routine_weeks", self._VERSION)
            .not_.is_("adopted_at", "null")
            .order("adopted_at", desc=True)
            .limit(1)
            .execute()
            .data
        )
        return version_of(rows[0]) if rows else None

    def version(self, number: int) -> RoutineVersion | None:
        rows = (
            self._mine("routine_weeks", self._VERSION)
            .eq("number", number)
            .is_("deleted_at", "null")
            .execute()
            .data
        )
        return version_of(rows[0]) if rows else None

    def versions(self) -> list[RoutineVersion]:
        rows = self._mine("routine_weeks", self._VERSION).order("number").execute().data
        return [version_of(row) for row in rows]

    def insert_version(self, days: dict[str, DayRoutine], trial: bool) -> int:
        # The version and its items in one transaction, see the SQL function.
        return (
            _writer()
            .rpc(
                "save_routine_version",
                {"p_user_id": self.user_id, "p_items": items_of(days), "p_trial": trial},
            )
            .execute()
            .data
        )

    def adopt_version(self, number: int) -> bool:
        return self._update_version(number, {"adopted_at": _now()}).execute().data != []

    def delete_trial(self, number: int) -> bool:
        query = self._update_version(number, {"deleted_at": _now()}).is_("adopted_at", "null")
        return query.execute().data != []

    def _update_version(self, number: int, fields: dict):
        return (
            _writer()
            .table("routine_versions")
            .update(fields)
            .eq("user_id", self.user_id)
            .eq("number", number)
            .is_("deleted_at", "null")
        )

    def rename_product(self, version: int, old: str, new: str) -> None:
        # One transaction, see the SQL function.
        _writer().rpc(
            "rename_product",
            {"p_user_id": self.user_id, "p_version": version, "p_old": old, "p_new": new},
        ).execute()

    def remove_product(self, version: int, name: str) -> None:
        _writer().rpc(
            "remove_product", {"p_user_id": self.user_id, "p_version": version, "p_name": name}
        ).execute()

    # -- "Mes produits": the account's product list, beyond any version -----------
    def own_product(self, name: str, key: str | None = None) -> None:
        row = {"user_id": self.user_id, "name": name}
        _writer().table("user_products").upsert(
            {**row, "product_key": key} if key else row,
            on_conflict="user_id,name",
            # Without a key, an existing row (and its link) is left as it is.
            ignore_duplicates=not key,
        ).execute()

    def disown_product(self, name: str) -> None:
        _writer().table("user_products").delete().eq("user_id", self.user_id).eq(
            "name", name
        ).execute()

    def owned_products(self) -> dict[str, str | None]:
        rows = self._mine("user_products", "name, product_key").execute().data
        return {row["name"]: row["product_key"] for row in rows}

    def owned_sheets(self) -> list[tuple[str, dict | None]]:
        # The sheet embedded through the product_key foreign key: one request, not one each.
        rows = (
            self._mine("user_products", "name, products(info)")
            .order("created_at", desc=True)
            .execute()
            .data
        )
        return [(row["name"], (row["products"] or {}).get("info")) for row in rows]

    def delete(self) -> None:
        # Through the account's own JWT: delete_account only ever removes the caller.
        self.client.rpc("delete_account").execute()

    # -- analyses: columns for what is queried, `result` for the rest -------------
    def insert_analysis(self, analysis: Analysis) -> str:
        row = {**analysis_row(analysis), "user_id": self.user_id}
        return _writer().table("analyses").insert(row).execute().data[0]["id"]

    def analyses(
        self, *, version: int | None = None, kind: str | None = None, limit: int | None = None
    ) -> list[Analysis]:
        query = self._mine("analysis_results").order("created_at", desc=True)
        if version is not None:
            query = query.eq("routine_version", version)
        if kind is not None:
            query = query.eq("kind", kind)
        if limit is not None:
            query = query.limit(limit)
        # `analysis_results` has already split `result` into columns.
        return [Analysis.model_validate(row) for row in query.execute().data]

    # -- chat, one row per message -----------------------------------------------
    def messages(self, version: int, limit: int | None = None) -> list[ChatMessage]:
        query = (
            self._mine("chat_messages", "role, content, products, created_at")
            .eq("routine_version", version)
            .order("created_at", desc=True)
            .order("id", desc=True)
        )
        if limit is not None:
            query = query.limit(limit)
        return [ChatMessage.model_validate(row) for row in reversed(query.execute().data)]

    def add_messages(self, version: int, messages: list[ChatMessage]) -> None:
        _writer().table("chat_messages").insert(
            [
                {"user_id": self.user_id, "routine_version": version}
                | m.model_dump(include={"role", "content", "products"})
                for m in messages
            ]
        ).execute()

    def conversations(self) -> list[Conversation]:
        rows = (
            self._mine("chat_messages", "routine_version, role, content, products, created_at")
            .order("created_at")
            .order("id")
            .execute()
            .data
        )
        conversations: dict[int, Conversation] = {}
        for row in rows:
            version = row["routine_version"]
            conversations.setdefault(version, Conversation(routine_version=version))
            conversations[version].messages.append(ChatMessage.model_validate(row))
        return list(conversations.values())

    # -- analysis jobs, written with the secret key like the store ----------------
    def start_job(self, kind: str, routine_version: int) -> AnalysisJob | None:
        try:
            rows = (
                _writer()
                .table("analysis_jobs")
                .insert({"user_id": self.user_id, "kind": kind, "routine_version": routine_version})
                .execute()
                .data
            )
        except PostgrestAPIError as error:
            if error.code == "23505":  # unique_violation: the one-running-job index
                return None
            raise
        return AnalysisJob.model_validate(rows[0])

    def job(self, job_id: str) -> AnalysisJob | None:
        rows = (
            self.client.table("analysis_jobs")
            .select("*")
            .eq("id", job_id)
            .eq("user_id", self.user_id)
            .execute()
            .data
        )
        return AnalysisJob.model_validate(rows[0]) if rows else None

    def progress_job(self, job_id: str, progress: dict) -> None:
        _writer().table("analysis_jobs").update(progress).eq("id", job_id).eq(
            "user_id", self.user_id
        ).eq("status", "running").execute()

    def finish_job(self, job_id: str, analysis_id: str) -> None:
        self._end_job(job_id, status="done", analysis_id=analysis_id)

    def fail_job(self, job_id: str, error: str) -> None:
        self._end_job(job_id, status="failed", error=error)

    def _end_job(self, job_id: str, **fields) -> None:
        # Only a running job: a late end never overwrites one the sweep or stale check closed.
        _writer().table("analysis_jobs").update({**fields, "finished_at": _now()}).eq(
            "id", job_id
        ).eq("user_id", self.user_id).eq("status", "running").execute()

    def fail_stale_jobs(self, before: datetime, error: str) -> list[str]:
        rows = (
            _writer()
            .table("analysis_jobs")
            .update({"status": "failed", "error": error, "finished_at": _now()})
            .eq("user_id", self.user_id)
            .eq("status", "running")
            .lt("started_at", before.isoformat())
            .execute()
            .data
        )
        return [row["id"] for row in rows]

    def pause_job(self, job_id: str, products: list[PendingProduct]) -> None:
        _writer().table("analysis_jobs").update(
            {"status": "paused", "pending_products": [p.model_dump() for p in products]}
        ).eq("id", job_id).eq("user_id", self.user_id).eq("status", "running").execute()

    def resume_job(self, job_id: str) -> AnalysisJob | None:
        rows = (
            _writer()
            .table("analysis_jobs")
            .update(
                {
                    "status": "running",
                    "started_at": _now(),
                    "stage": 0,
                    "products_done": 0,
                    "products_total": 0,
                    "pending_products": [],
                }
            )
            .eq("id", job_id)
            .eq("user_id", self.user_id)
            .eq("status", "paused")
            .execute()
            .data
        )
        return AnalysisJob.model_validate(rows[0]) if rows else None

    def abandon_jobs(self, job_id: str | None = None) -> None:
        query = (
            _writer()
            .table("analysis_jobs")
            .update({"status": "abandoned", "finished_at": _now()})
            .eq("user_id", self.user_id)
            .eq("status", "paused")
        )
        (query.eq("id", job_id) if job_id else query).execute()

    # -- product research cache, shared by every user ----------------------------
    def product(self, key: str) -> dict | None:
        rows = self.client.table("products").select("info").eq("normalized", key).execute().data
        return rows[0]["info"] if rows else None

    def product_names(self) -> list[tuple[str, str]]:
        # ponytail: the whole table, for a similarity pass done in Python. PostgREST caps
        # the answer at max_rows (1 000), so past that the shortlist only ever sees a
        # slice and a cached product can be missed. Move the matching server-side
        # (pg_trgm + an RPC) when the table gets there.
        rows = self.client.table("products").select("normalized, name").execute().data
        return [(row["normalized"], row["name"]) for row in rows]

    def add_product(self, key: str, name: str, info: dict) -> None:
        _fill_cache("products", {"normalized": key, "name": name, "info": info})

    def alias(self, key: str) -> str | None:
        rows = (
            self.client.table("product_aliases")
            .select("canonical")
            .eq("normalized", key)
            .execute()
            .data
        )
        return rows[0]["canonical"] if rows else None

    def add_alias(self, key: str, canonical: str) -> None:
        _fill_cache("product_aliases", {"normalized": key, "canonical": canonical})

    # -- quotas ------------------------------------------------------------------
    def consume(self, kind: str) -> str:
        # Checked and incremented in SQL: a check done here would race with a second tab,
        # and a ceiling the client could pass as an argument is not a ceiling. An analysis
        # unit is also recorded on the running job, for `refund`.
        return self.client.rpc("consume_quota", {"kind": kind}).execute().data

    def refund(self, job_id: str) -> None:
        # The job id alone: the function reads the account and the source from its row.
        _refund(job_id)

    def limits(self) -> dict[str, int]:
        # Display only: the ceiling is enforced by consume_quota, which reads the same row.
        rows = self.client.table("quota_limits").select("kind, per_user").execute().data
        return {row["kind"]: row["per_user"] for row in rows}
