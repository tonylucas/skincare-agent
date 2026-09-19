"""The one SQLite file: the store, and the product research cache."""

from __future__ import annotations

import os
import sqlite3
from pathlib import Path

DEFAULT_PATH = "skincare.sqlite"


def path() -> Path:
    """Read the env var at call time so tests can point it at a temporary file."""
    return Path(os.environ.get("SKINCARE_DB", DEFAULT_PATH))


def connect() -> sqlite3.Connection:
    """`with connection` commits but never closes, so every caller wraps this in closing()."""
    connection = sqlite3.connect(path())
    connection.executescript(_SCHEMA)
    return connection


_SCHEMA = """
CREATE TABLE IF NOT EXISTS store (
    id   INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL
);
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
