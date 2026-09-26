"""Supabase access: one client per logged-in user, so RLS does the partitioning.

The client carries the user's JWT, so every query below is already restricted to that
user by the policies in `supabase/migrations`. Nothing here filters by `user_id` for
security — an application-side filter is a bug waiting to happen, not a boundary.

The `Database` object is deliberately a thin, closed set of operations rather than a
raw client passed around: it is what the tests replace, and it keeps the SQL surface
small enough to audit.

Writes are the exception: users only read. The product research cache is shared by every
account, so no user may write it; and the store is written by the server only, because
a front holding the user's JWT could otherwise write any size of text into it and bypass
the API's limits (the bill follows). Both go through the secret key
(`SUPABASE_SECRET_KEY`), which bypasses RLS: the store write filters on the `user_id`
that Supabase auth returned, never on a value the caller sends. That key exists
server-side only (the API), never in a front. The analysis jobs follow the same rule,
and so does a background analysis's reading (`Database.detached`), which is why the
store read filters on `user_id` too.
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

    # -- the store, one JSON blob per user ---------------------------------------
    def detached(self) -> Database:
        """The same user, read through the secret key instead of their JWT.

        For work that outlives the request (a background analysis): the access token may
        expire mid-run. Only reads that filter on `user_id` explicitly are safe on it.
        """
        return Database(_writer(), self.user_id)

    def read_store(self) -> dict | None:
        # Redundant under RLS, but the only boundary on a detached() session.
        rows = self.client.table("stores").select("data").eq("user_id", self.user_id).execute().data
        return rows[0]["data"] if rows else None

    def write_store(self, data: dict) -> None:
        # user_id comes from Supabase auth (the checked access token), never from the
        # request: with RLS bypassed, it is the boundary.
        _writer().table("stores").upsert(
            {"user_id": self.user_id, "data": data}, on_conflict="user_id"
        ).execute()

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

    def finish_job(self, job_id: str, analysis_created_at: datetime) -> None:
        self._end_job(job_id, status="done", analysis_created_at=analysis_created_at.isoformat())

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
