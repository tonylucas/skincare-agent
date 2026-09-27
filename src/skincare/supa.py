"""Supabase access: one client per logged-in user, so RLS does the partitioning.

The client carries the user's JWT, so every query below is already restricted to that
user by the policies in `supabase/migrations`. Nothing here filters by `user_id` for
security — an application-side filter is a bug waiting to happen, not a boundary.

The `Database` object is deliberately a thin, closed set of operations rather than a
raw client passed around: it is what the tests replace, and it keeps the SQL surface
small enough to audit.

Writes are the exception: users only read. The product research cache is shared by every
account, so no user may write it; and the account's data (profile, routine versions,
analyses, chat, jobs) is written by the server only, because a front holding the user's
JWT could otherwise write any size of text into it and bypass the API's limits (the bill
follows). Both go through the secret key (`SUPABASE_SECRET_KEY`), which bypasses RLS:
every such write sets or filters on the `user_id` that Supabase auth returned, never on a
value the caller sends. That key exists server-side only (the API), never in a front. A
background analysis also reads through it (`Database.detached`), which is why the
account's reads filter on `user_id` too.

Rows go in and out as plain dicts; `repository.py` maps them to the domain models.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime

from dotenv import load_dotenv
from supabase import Client, PostgrestAPIError, create_client

logger = logging.getLogger(__name__)


def paused() -> bool:
    """Global kill switch, flipped by an environment variable on the deployment.

    The way public AI side projects die is a four-figure invoice on a Monday morning.
    This is the lever that does not require a deploy to think about.
    """
    load_dotenv()
    return os.environ.get("SKINCARE_PAUSED", "").lower() in ("1", "true", "yes")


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
    _writer().table("analysis_jobs").update(
        {"status": "failed", "error": error, "finished_at": _now()}
    ).eq("status", "running").execute()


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
    return Database(client, response.user.id)


class Database:
    """Every read and write of one logged-in user."""

    def __init__(self, client: Client, user_id: str) -> None:
        self.client = client
        self.user_id = user_id

    def detached(self) -> Database:
        """The same user, read through the secret key instead of their JWT.

        For work that outlives the request (a background analysis): the access token may
        expire mid-run. Only reads that filter on `user_id` explicitly are safe on it,
        which every account read below does.
        """
        return Database(_writer(), self.user_id)

    def _mine(self, table: str, columns: str = "*"):
        # Redundant under RLS, but the only boundary on a detached() session.
        return self.client.table(table).select(columns).eq("user_id", self.user_id)

    # -- profile: the two free texts ---------------------------------------------
    def read_profile(self) -> dict | None:
        rows = self._mine("profiles", "symptoms, profile:about").execute().data
        return rows[0] if rows else None

    def write_profile(self, symptoms: str, profile: str) -> None:
        _writer().table("profiles").upsert(
            {
                "user_id": self.user_id,
                "symptoms": symptoms,
                "about": profile,
                "updated_at": _now(),
            },
            on_conflict="user_id",
        ).execute()

    # -- routine versions, one row per product tag --------------------------------
    _VERSION = (
        "number, created_at, adopted_at, deleted_at,"
        " routine_items(day, moment, position, name, active)"
    )

    def current_version(self) -> dict | None:
        """The routine: the latest adopted version (a deleted one never was adopted)."""
        rows = (
            self._mine("routine_versions", self._VERSION)
            .not_.is_("adopted_at", "null")
            .order("adopted_at", desc=True)
            .limit(1)
            .execute()
            .data
        )
        return rows[0] if rows else None

    def version(self, number: int) -> dict | None:
        """A version that was not deleted."""
        rows = (
            self._mine("routine_versions", self._VERSION)
            .eq("number", number)
            .is_("deleted_at", "null")
            .execute()
            .data
        )
        return rows[0] if rows else None

    def versions(self) -> list[dict]:
        return self._mine("routine_versions", self._VERSION).order("number").execute().data

    def save_version(self, items: list[dict], trial: bool = False) -> int:
        """The next version and its items, in one transaction (see the SQL function)."""
        return (
            _writer()
            .rpc(
                "save_routine_version",
                {"p_user_id": self.user_id, "p_items": items, "p_trial": trial},
            )
            .execute()
            .data
        )

    def adopt_version(self, number: int) -> bool:
        """Make a version the routine; False when it does not exist or was deleted."""
        return self._update_version(number, {"adopted_at": _now()}).execute().data != []

    def delete_trial(self, number: int) -> bool:
        """Soft-delete a trial; False unless it is a live, never adopted version."""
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
        """Same rule as `RoutineVersion.rename`: where `new` is already, `old` is dropped."""

        def items():
            return _writer().table("routine_items")

        taken = (
            items()
            .select("day, moment")
            .eq("user_id", self.user_id)
            .eq("version", version)
            .eq("name", new)
            .execute()
            .data
        )
        # ponytail: one delete per clashing moment (14 at most), not atomic with the update;
        # a SQL function if it ever matters.
        for row in taken:
            items().delete().eq("user_id", self.user_id).eq("version", version).eq(
                "day", row["day"]
            ).eq("moment", row["moment"]).eq("name", old).execute()
        items().update({"name": new}).eq("user_id", self.user_id).eq("version", version).eq(
            "name", old
        ).execute()

    # -- "Mes produits": the account's product list, beyond any version -----------
    def own_product(self, name: str, key: str | None = None) -> None:
        """Add the product to the list; with `key`, also link it to its sheet."""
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

    # -- analyses: columns for what is queried, `result` for the rest -------------
    def insert_analysis(self, row: dict) -> str:
        rows = _writer().table("analyses").insert({**row, "user_id": self.user_id}).execute().data
        return rows[0]["id"]

    def analyses(
        self, *, version: int | None = None, kind: str | None = None, limit: int | None = None
    ) -> list[dict]:
        """Newest first."""
        query = self._mine("analyses").order("created_at", desc=True)
        if version is not None:
            query = query.eq("routine_version", version)
        if kind is not None:
            query = query.eq("kind", kind)
        if limit is not None:
            query = query.limit(limit)
        return query.execute().data

    # -- chat, one row per message -----------------------------------------------
    def messages(self, version: int, limit: int | None = None) -> list[dict]:
        """Oldest first; with `limit`, the latest ones."""
        query = (
            self._mine("chat_messages", "role, content, created_at")
            .eq("routine_version", version)
            .order("created_at", desc=True)
            .order("id", desc=True)
        )
        if limit is not None:
            query = query.limit(limit)
        return list(reversed(query.execute().data))

    def add_messages(self, version: int, messages: list[tuple[str, str]]) -> None:
        """In one insert: a question is never stored without its answer."""
        _writer().table("chat_messages").insert(
            [
                {"user_id": self.user_id, "routine_version": version, "role": r, "content": c}
                for r, c in messages
            ]
        ).execute()

    def all_messages(self) -> list[dict]:
        return (
            self._mine("chat_messages", "routine_version, role, content, created_at")
            .order("created_at")
            .order("id")
            .execute()
            .data
        )

    # -- analysis jobs, written with the secret key like the store ----------------
    def start_job(self, kind: str, routine_version: int) -> dict | None:
        """Insert a running job, or None when this account already has one running."""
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
        return rows[0]

    def finish_job(self, job_id: str, analysis_id: str) -> None:
        self._end_job(job_id, status="done", analysis_id=analysis_id)

    def fail_job(self, job_id: str, error: str) -> None:
        self._end_job(job_id, status="failed", error=error)

    def _end_job(self, job_id: str, **fields) -> None:
        # Only a running job: a late end never overwrites one the sweep or stale check closed.
        _writer().table("analysis_jobs").update({**fields, "finished_at": _now()}).eq(
            "id", job_id
        ).eq("user_id", self.user_id).eq("status", "running").execute()

    def fail_stale_jobs(self, before: datetime, error: str) -> bool:
        """Fail this account's running jobs started before `before`; True if any was."""
        rows = (
            _writer()
            .table("analysis_jobs")
            .update({"status": "failed", "error": error, "finished_at": _now()})
            .eq("user_id", self.user_id)
            .eq("status", "running")
            .lt("created_at", before.isoformat())
            .execute()
            .data
        )
        return bool(rows)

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
        # Whoever researched it first wins: a second write of the same product is a
        # no-op rather than an error.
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
        """Book one analysis or one chat message: "ok", "user" or "global".

        "user" means this account's daily quota is spent, "global" the whole service's.
        Checked and incremented in SQL: a check done here would race with a second tab,
        and a ceiling the client could pass as an argument is not a ceiling.
        """
        return self.client.rpc("consume_quota", {"kind": kind}).execute().data

    def limits(self) -> dict[str, int]:
        """Today's per-account ceiling for each kind, as set in the quota_limits table.

        Display only: the ceiling is enforced by consume_quota, which reads the same row.
        """
        rows = self.client.table("quota_limits").select("kind, per_user").execute().data
        return {row["kind"]: row["per_user"] for row in rows}
