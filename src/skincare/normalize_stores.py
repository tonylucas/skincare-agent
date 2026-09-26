"""One-off: rewrite every stored blob in the shape the current models serialize.

The front reads `stores.data` straight from Supabase and expects what `GET /store` sends:
structured causes, `when`, `level`, `status_label`… Rows last written by an older
version of the app hold legacy shapes that only `Store.model_validate` understands, so
they are validated and dumped again here, once, before the front goes live.

    uv run python -m skincare.normalize_stores          # dry run: counts only
    uv run python -m skincare.normalize_stores --write  # rewrites the rows that change
"""

from __future__ import annotations

import logging
import sys

from skincare.models import Store
from skincare.supa import _secret_client

logger = logging.getLogger(__name__)


def normalized(data: dict) -> dict | None:
    """The blob as the current models dump it, or None when it is already in that shape."""
    fresh = Store.model_validate(data).model_dump(mode="json")
    return None if fresh == data else fresh


def main(write: bool) -> int:
    client = _secret_client()
    if client is None:
        logger.error("SUPABASE_SECRET_KEY manquante : impossible de relire les stores.")
        return 1
    # ponytail: every row in one read, fine for a handful of accounts; page with
    # .range() past PostgREST's max_rows (1 000).
    rows = client.table("stores").select("user_id, data").execute().data
    changed = unreadable = 0
    for row in rows:
        try:
            fresh = normalized(row["data"])
        except ValueError:
            # Left untouched, as load_store does: it can still be recovered by hand.
            unreadable += 1
            logger.warning("Store illisible, laissé tel quel : %s", row["user_id"])
            continue
        if fresh is None:
            continue
        changed += 1
        if write:
            client.table("stores").update({"data": fresh}).eq("user_id", row["user_id"]).execute()
    verb = "réécrits" if write else "à réécrire"
    logger.info("%d stores, %d %s, %d illisibles.", len(rows), changed, verb, unreadable)
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    sys.exit(main(write="--write" in sys.argv))
