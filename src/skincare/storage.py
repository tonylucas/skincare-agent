"""Persistence of the whole Store as one JSON blob in the SQLite file.

A blob, not a normalised schema: the app reads the entire store on every rerun anyway and
writes it whole on every change, so tables per entity would buy nothing but migrations.
SQLite lifts the ~5 MB ceiling of the browser localStorage this used to live in, and being
synchronous it also removes the write-may-not-land races that came with it.
"""

from __future__ import annotations

from contextlib import closing

from skincare import db
from skincare.models import Store


def load_store() -> Store:
    """Read the store. Never raises: a corrupt row must not lock the user out."""
    # ponytail: parsed on every rerun rather than cached in the session. It is a few
    # hundred KB of JSON; cache it in st.session_state if that ever shows up in a profile.
    with closing(db.connect()) as connection:
        row = connection.execute("SELECT data FROM store WHERE id = 1").fetchone()
    if row is None:
        return Store()
    try:
        return Store.model_validate_json(row[0])
    except ValueError:
        # Trust boundary: invalid JSON or a stale schema starts fresh rather than crash.
        # The row is left untouched so the data can still be recovered by hand.
        return Store()


def save_store(store: Store) -> None:
    with closing(db.connect()) as connection, connection:
        connection.execute(
            "INSERT OR REPLACE INTO store (id, data) VALUES (1, ?)", (store.model_dump_json(),)
        )


def is_empty() -> bool:
    """True while nothing has ever been saved, used to offer the browser import."""
    with closing(db.connect()) as connection:
        return connection.execute("SELECT 1 FROM store WHERE id = 1").fetchone() is None
