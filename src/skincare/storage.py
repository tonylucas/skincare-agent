"""Persistence of the whole Store as one JSON blob, one row per user.

A blob, not a normalised schema: the app reads the entire store on every rerun anyway and
writes it whole on every change, so tables per entity would buy nothing but migrations.
"""

from __future__ import annotations

from skincare.models import Store
from skincare.supa import Database


class UnreadableStore(ValueError):
    """The row exists but no longer validates."""


def load_store(db: Database) -> Store:
    """Read the store. Raises UnreadableStore rather than hand back an empty one.

    Starting fresh looked safer, but every writer loads then saves the whole blob: the
    first save of an empty store would erase the row for good. Left untouched, it can
    still be recovered by hand.
    """
    data = db.read_store()
    if data is None:
        return Store()
    try:
        return Store.model_validate(data)
    except ValueError as error:
        raise UnreadableStore("Store row failed validation.") from error


def save_store(db: Database, store: Store) -> None:
    db.write_store(store.model_dump(mode="json"))
