"""SQLite cache of the product research, keyed by a normalized product name.

The same product is written differently from one day to the next ("gel moussant svr
sebiaclear" vs "SEBIACLEAR Gel Moussant"), so an exact key is not enough. Lookup goes:
exact normalized key, then alias table, then a token-overlap shortlist arbitrated by the
model. The arbitration is stored as an alias, so the question is asked once per spelling.
"""

from __future__ import annotations

import os
import re
import sqlite3
import unicodedata
from contextlib import closing
from pathlib import Path

from pydantic import BaseModel

from skincare.models import ProductInfo

# The shortlist is about recall, the model provides the precision: better to hand it a
# candidate it will reject than to miss a re-spelling. Kept high enough that two products
# of the same range ("gel moussant" vs "crème active") never even reach it.
SHORTLIST_THRESHOLD = 0.3
SHORTLIST_SIZE = 5

_SCHEMA = """
CREATE TABLE IF NOT EXISTS products (
    normalized TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    info       TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS aliases (
    normalized TEXT PRIMARY KEY,
    canonical  TEXT NOT NULL
);
"""


class _Match(BaseModel):
    """Which shortlisted product the queried name refers to, if any."""

    same_as: str = ""


def _connect() -> sqlite3.Connection:
    # `with connection` commits but never closes: Streamlit reruns forever, so every
    # caller wraps this in contextlib.closing.
    path = Path(os.environ.get("SKINCARE_CACHE_DB", "products.sqlite"))
    connection = sqlite3.connect(path)
    connection.executescript(_SCHEMA)
    return connection


def normalize(name: str) -> str:
    """Lowercase, accent-free, punctuation-free, token-sorted key.

    Sorting the tokens makes the key insensitive to word order, which already catches
    "Gel moussant Sebiaclear" vs "Sebiaclear gel moussant" without any similarity pass.
    """
    text = unicodedata.normalize("NFKD", name.lower())
    text = "".join(char for char in text if not unicodedata.combining(char))
    return " ".join(sorted(re.findall(r"[a-z0-9]+", text)))


def similarity(left: str, right: str) -> float:
    """Jaccard index over the normalized tokens."""
    left_tokens, right_tokens = set(left.split()), set(right.split())
    if not left_tokens or not right_tokens:
        return 0.0
    return len(left_tokens & right_tokens) / len(left_tokens | right_tokens)


def _shortlist(key: str, rows: list[tuple[str, str]]) -> list[tuple[str, str]]:
    scored = [(similarity(key, normalized), normalized, name) for normalized, name in rows]
    scored = [item for item in scored if item[0] >= SHORTLIST_THRESHOLD]
    scored.sort(reverse=True)
    return [(normalized, name) for _, normalized, name in scored[:SHORTLIST_SIZE]]


def _arbitrate(name: str, candidates: list[tuple[str, str]], llm) -> str | None:
    """Ask the model which shortlisted product is the same one. Returns its key, or None."""
    listing = "\n".join(f"{index}. {label}" for index, (_, label) in enumerate(candidates, 1))
    match = llm.with_structured_output(_Match).invoke(
        "Tu es un expert en cosmétique. Deux personnes écrivent le même produit "
        "différemment (marque omise, ordre des mots, abréviations).\n"
        f"Produit recherché : « {name} ».\n"
        f"Produits déjà connus :\n{listing}\n\n"
        "Si l'un d'eux est exactement le même produit (même marque, même gamme, même "
        "formule), recopie son libellé à l'identique dans same_as. Deux produits d'une "
        "même gamme mais de formules différentes (un gel et une crème, deux teintes, "
        "deux concentrations) ne sont PAS le même produit. Dans le doute, laisse "
        "same_as vide."
    )
    answer = normalize(match.same_as or "")
    if not answer:
        return None
    return next((key for key, label in candidates if normalize(label) == answer), None)


def get(name: str, llm=None) -> ProductInfo | None:
    """Return the cached research for this product, whatever its spelling."""
    key = normalize(name)
    if not key:
        return None
    with closing(_connect()) as connection, connection:
        row = connection.execute(
            "SELECT info FROM products WHERE normalized = ?", (key,)
        ).fetchone()
        if row:
            return ProductInfo.model_validate_json(row[0])

        alias = connection.execute(
            "SELECT canonical FROM aliases WHERE normalized = ?", (key,)
        ).fetchone()
        if alias:
            row = connection.execute(
                "SELECT info FROM products WHERE normalized = ?", (alias[0],)
            ).fetchone()
            return ProductInfo.model_validate_json(row[0]) if row else None

        if llm is None:
            return None
        candidates = _shortlist(
            key, connection.execute("SELECT normalized, name FROM products").fetchall()
        )
        if not candidates:
            return None

    canonical = _arbitrate(name, candidates, llm)
    with closing(_connect()) as connection, connection:
        # Remember the verdict either way: a miss is as expensive to recompute as a hit.
        connection.execute(
            "INSERT OR REPLACE INTO aliases (normalized, canonical) VALUES (?, ?)",
            (key, canonical or key),
        )
        if canonical is None:
            return None
        row = connection.execute(
            "SELECT info FROM products WHERE normalized = ?", (canonical,)
        ).fetchone()
    return ProductInfo.model_validate_json(row[0]) if row else None


def put(name: str, info: ProductInfo) -> None:
    key = normalize(name)
    if not key:
        return
    with closing(_connect()) as connection, connection:
        connection.execute(
            "INSERT OR REPLACE INTO products (normalized, name, info) VALUES (?, ?, ?)",
            (key, name, info.model_dump_json()),
        )


def clear() -> None:
    """Drop every cached research. Exposed to the UI so a stale answer can be refreshed."""
    with closing(_connect()) as connection, connection:
        connection.execute("DELETE FROM products")
        connection.execute("DELETE FROM aliases")
