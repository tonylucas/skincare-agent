"""Persistence of the whole Store as one JSON blob in the browser localStorage."""

from __future__ import annotations

import streamlit as st
from streamlit_local_storage import LocalStorage

from skincare.models import Store

STORAGE_KEY = "skincare_store"
_STATE_KEY = "_store"


def _local_storage() -> LocalStorage:
    """One component instance per session: re-mounting it on every rerun makes it flicker."""
    if "_local_storage" not in st.session_state:
        st.session_state["_local_storage"] = LocalStorage(key="skincare_ls")
    return st.session_state["_local_storage"]


def load_store() -> Store:
    """Read the store from session state, else from localStorage. Never raises."""
    store = st.session_state.get(_STATE_KEY)
    if isinstance(store, Store):
        return store

    storage = _local_storage()
    raw = storage.getItem(STORAGE_KEY)
    if raw is None:
        # The browser answers on a later rerun; ask again instead of caching an empty store.
        storage.refreshItems()
        raw = storage.getItem(STORAGE_KEY)
    if raw is None:
        return Store()

    store = Store()
    if isinstance(raw, str) and raw:
        try:
            store = Store.model_validate_json(raw)
        except ValueError:
            # Trust boundary: invalid JSON or stale schema -> start fresh rather than crash.
            st.warning("Données locales illisibles, une routine vierge a été créée.")
    st.session_state[_STATE_KEY] = store
    return store


def save_store(store: Store) -> None:
    st.session_state[_STATE_KEY] = store
    _local_storage().setItem(STORAGE_KEY, store.model_dump_json(), key="skincare_ls_set")
