"""One-shot recovery of the data written by the previous, localStorage-backed version.

Kept only until the migration is done: delete this module and the streamlit-local-storage
dependency once nothing is left to import.
"""

from __future__ import annotations

import streamlit as st

from skincare.models import Store

STORAGE_KEY = "skincare_store"


def offer(save) -> bool:
    """Show the import button and return True once data has been imported.

    The reader is mounted on every run, not behind the button: the component answers a
    rerun late, so a button-triggered read would always come back empty.
    """
    store = _read_browser()
    st.warning(
        "Tes données vivaient jusqu'ici dans le navigateur, elles sont désormais "
        "stockées dans le fichier SQLite de l'application."
    )
    if store is None:
        st.caption("Aucune routine trouvée dans ce navigateur.")
        return False
    label = (
        f"Importer {len(store.versions)} version(s) et "
        f"{len(store.analyses)} analyse(s) du navigateur"
    )
    if not st.button(label, type="primary", key="import_browser"):
        return False
    save(store)
    st.success(f"{len(store.versions)} version(s) et {len(store.analyses)} analyse(s) importées.")
    return True


def _read_browser() -> Store | None:
    try:
        from streamlit_local_storage import _st_local_storage

        items = _st_local_storage(method="getAll", key="skincare_import", default=None)
    except Exception:  # noqa: BLE001 - a failed import must not block a fresh start
        return None
    raw = (items or {}).get(STORAGE_KEY)
    if not isinstance(raw, str) or not raw:
        return None
    try:
        return Store.model_validate_json(raw)
    except ValueError:
        return None
