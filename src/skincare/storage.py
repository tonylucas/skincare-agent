"""Persistence of the whole Store as one JSON blob in the browser localStorage."""

from __future__ import annotations

import streamlit as st
from streamlit_local_storage import LocalStorage

from skincare.models import Store

STORAGE_KEY = "skincare_store"
_STATE_KEY = "_store"
_COMPONENT_KEY = "skincare_ls"


def _local_storage() -> LocalStorage:
    """Rebuilt on every run on purpose.

    The component answers on a *later* rerun: keeping one instance around would pin
    `storedItems` to the empty snapshot of the first run. Rebuilding reads whatever
    Streamlit has since stored under the component key, and mounting it twice in the
    same run would raise StreamlitDuplicateElementKey.
    """
    return LocalStorage(key=_COMPONENT_KEY)


def load_store() -> Store:
    """Read the store from session state, else from localStorage. Never raises."""
    store = st.session_state.get(_STATE_KEY)
    if isinstance(store, Store):
        return store

    raw = _local_storage().getItem(STORAGE_KEY)
    if not (isinstance(raw, str) and raw):
        # Either the browser has not answered yet, or there is nothing stored. Returning
        # an *uncached* empty store means a late answer is still picked up; caching it
        # would hide the saved routine for the whole session. Typed-in text lives in the
        # widget state, so nothing is lost in the meantime.
        return Store()

    try:
        store = Store.model_validate_json(raw)
    except ValueError:
        # Trust boundary: invalid JSON or stale schema -> start fresh rather than crash.
        st.warning("Données locales illisibles, une routine vierge a été créée.")
        store = Store()
    st.session_state[_STATE_KEY] = store
    return store


def save_store(store: Store) -> None:
    st.session_state[_STATE_KEY] = store
    _local_storage().setItem(STORAGE_KEY, store.model_dump_json(), key="skincare_ls_set")
