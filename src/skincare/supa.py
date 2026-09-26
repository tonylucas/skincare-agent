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
server-side only (API, Streamlit), never in a front.
"""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime

from dotenv import load_dotenv
from supabase import Client, create_client

logger = logging.getLogger(__name__)


def configured() -> bool:
    load_dotenv()
    return bool(os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_PUBLISHABLE_KEY"))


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
    """The RLS-bypassing client, for the shared product cache only. None when unset."""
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
    by every PostgREST request, table() and rpc() alike, so RLS applies as for sign_in.
    """
    client = _client()
    response = client.auth.get_user(token)
    if response is None:
        raise ValueError("Missing access token.")
    client.postgrest.auth(token)
    return Database(client, response.user.id)


def sign_in(email: str, password: str) -> Database:
    client = _client()
    response = client.auth.sign_in_with_password({"email": email, "password": password})
    return Database(client, response.user.id)


def restore(refresh_token: str) -> Database:
    """Rebuild a session from a refresh token kept in the browser.

    The access token is never stored: it lives an hour and is re-minted here. A refresh
    token that Supabase has revoked or rotated away simply raises, and the caller falls
    back to the login screen.
    """
    client = _client()
    response = client.auth.refresh_session(refresh_token)
    return Database(client, response.user.id)


def sign_up(email: str, password: str) -> Database | None:
    """Create the account. Returns None when the project requires an email confirmation.

    Only called once the health-data consent box is ticked, so the account carries the
    date of that consent: it is what shows, later, that the processing had a basis.
    """
    client = _client()
    response = client.auth.sign_up(
        {
            "email": email,
            "password": password,
            "options": {"data": {"health_data_consent_at": datetime.now(UTC).isoformat()}},
        }
    )
    if response.session is None:
        return None
    return Database(client, response.user.id)


class Database:
    """Every read and write of one logged-in user."""

    def __init__(self, client: Client, user_id: str) -> None:
        self.client = client
        self.user_id = user_id

    @property
    def refresh_token(self) -> str:
        """The only credential worth keeping in the browser, and the least dangerous."""
        session = self.client.auth.get_session()
        return session.refresh_token if session else ""

    # -- the store, one JSON blob per user ---------------------------------------
    def read_store(self) -> dict | None:
        rows = self.client.table("stores").select("data").execute().data
        return rows[0]["data"] if rows else None

    def write_store(self, data: dict) -> None:
        # user_id comes from Supabase auth (sign-in, refresh or access token), never from
        # the request: with RLS bypassed, it is the boundary.
        client = _secret_client()
        if client is None:
            raise RuntimeError("SUPABASE_SECRET_KEY manquante : impossible d'enregistrer.")
        client.table("stores").upsert(
            {"user_id": self.user_id, "data": data}, on_conflict="user_id"
        ).execute()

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

    # -- quotas and account ------------------------------------------------------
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

    def credits(self) -> dict[str, int]:
        """Extra units granted to this account, spent once the day's quota is used up."""
        rows = self.client.table("quota_credits").select("kind, remaining").execute().data
        return {row["kind"]: row["remaining"] for row in rows}

    def usage_today(self) -> dict:
        # "today" is a Postgres date literal, resolved server-side like the `current_date`
        # used by consume_quota — computing the date here would use the wrong clock.
        rows = self.client.table("usage").select("*").eq("day", "today").execute().data
        return rows[0] if rows else {"analyses": 0, "chat_messages": 0}

    def delete_account(self) -> None:
        """Erase the account and, by cascade, everything attached to it."""
        self.client.rpc("delete_account", {}).execute()
        self.client.auth.sign_out()
