"""Persistence of the whole Store as one JSON blob in the browser localStorage."""

from __future__ import annotations

import streamlit as st

# ponytail: the LocalStorage wrapper is bypassed on purpose. It mounts its reader only on
# the first run of a session and caches the answer, so Streamlit garbage-collects the
# component state and a later run reads {} — indistinguishable from an empty browser, and
# the next save then overwrites the real history. The underlying component gives us the
# distinction for free: default=None means "not answered yet".
from streamlit_local_storage import _st_local_storage

from skincare.models import Store

STORAGE_KEY = "skincare_store"
_READ_KEY = "skincare_ls_read"
_WRITE_KEY = "skincare_ls_write"
_STATE_KEY = "_store"
_ANSWERED_KEY = "_storage_answered"


def _read_all() -> dict | None:
    """Mount the reader once per run. None until the browser has answered.

    Mounting it on every run is what keeps the component alive: a component that stops
    being rendered has its value dropped by Streamlit.
    """
    items = _st_local_storage(method="getAll", key=_READ_KEY, default=None)
    st.session_state[_ANSWERED_KEY] = items is not None
    return items


def answered() -> bool:
    """True once the browser has handed over its localStorage content this session."""
    return bool(st.session_state.get(_ANSWERED_KEY))


def load_store() -> Store:
    """Read the store from localStorage. Never raises, never invents an empty history."""
    items = _read_all()
    if items is None:
        # Not answered yet. Returning an *uncached* empty store lets the next run pick up
        # the real one, and save_store() refuses to write until then.
        return Store()

    cached = st.session_state.get(_STATE_KEY)
    if isinstance(cached, Store):
        return cached

    raw = items.get(STORAGE_KEY)
    store = Store()
    if isinstance(raw, str) and raw:
        try:
            store = Store.model_validate_json(raw)
        except ValueError:
            # Trust boundary: invalid JSON or stale schema -> start fresh rather than crash.
            st.warning("Données locales illisibles, une routine vierge a été créée.")
    st.session_state[_STATE_KEY] = store
    return store


def save_store(store: Store) -> bool:
    """Persist the store. False when the browser has not answered yet, so nothing is lost."""
    if not st.session_state.get(_ANSWERED_KEY):
        return False
    st.session_state[_STATE_KEY] = store
    _st_local_storage(
        method="setItem",
        itemKey=STORAGE_KEY,
        itemValue=store.model_dump_json(),
        key=_WRITE_KEY,
    )
    return True
