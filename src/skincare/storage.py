"""Persistence of the whole Store as one JSON blob, one row per user.

A blob, not a normalised schema: the app reads the entire store on every rerun anyway and
writes it whole on every change, so tables per entity would buy nothing but migrations.
"""

from __future__ import annotations

from skincare.models import Store
from skincare.supa import Database


def load_store(db: Database) -> Store:
    """Read the store. Never raises: a corrupt row must not lock the user out."""
    data = db.read_store()
    if data is None:
        return Store()
    try:
        return Store.model_validate(data)
    except ValueError:
        # Trust boundary: a stale schema starts fresh rather than crash. The row is left
        # untouched so the data can still be recovered by hand.
        return Store()


def save_store(db: Database, store: Store) -> None:
    db.write_store(store.model_dump(mode="json"))
