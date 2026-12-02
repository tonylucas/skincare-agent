"""Week, moments, observed concerns and the clock, shared by every model."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

DAYS: tuple[str, ...] = (
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
)

# UI labels stay in French (end-user facing).
DAY_LABELS: dict[str, str] = {
    "monday": "Lundi",
    "tuesday": "Mardi",
    "wednesday": "Mercredi",
    "thursday": "Jeudi",
    "friday": "Vendredi",
    "saturday": "Samedi",
    "sunday": "Dimanche",
}
MOMENTS: tuple[str, ...] = ("morning", "evening")
Day = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
Moment = Literal["morning", "evening", "both"]
MOMENT_LABELS: dict[str, str] = {"morning": "Matin", "evening": "Soir"}

# The languages the app speaks, as the person picks them (`user_metadata.language`). The
# front has one translation file per entry: a language added here without its file fails
# its typecheck. The name tells the model which language to answer in.
Language = Literal["fr-FR", "en-US", "pt-BR"]
LANGUAGE_NAMES: dict[str, str] = {
    "fr-FR": "français",
    "en-US": "anglais américain",
    "pt-BR": "portugais du Brésil",
}
# Accounts created before the choice existed were all French.
DEFAULT_LANGUAGE: Language = "fr-FR"


def language_of(metadata: dict | None) -> Language:
    """The account's language from its auth metadata, which the person can write freely."""
    value = (metadata or {}).get("language")
    return value if value in LANGUAGE_NAMES else DEFAULT_LANGUAGE


# "Ce que tu observes": the chips the person checks, stored as these keys (the
# `profiles.concerns` check lists them too), labelled for the person and the model.
# The most frequent ones, weighted towards what a routine causes (stinging, peeling).
Concern = Literal[
    "breakouts",
    "blackheads",
    "shine",
    "redness",
    "tightness",
    "stinging",
    "peeling",
    "dry_patches",
    "dull",
]
CONCERN_LABELS: dict[str, str] = {
    "breakouts": "Boutons",
    "blackheads": "Points noirs",
    "shine": "Peau qui brille",
    "redness": "Rougeurs",
    "tightness": "Tiraillements",
    "stinging": "Picotements, brûlures",
    "peeling": "Peau qui pèle",
    "dry_patches": "Zones sèches",
    "dull": "Teint terne",
}


def describe_symptoms(concerns: list[str], note: str) -> str:
    """The checked chips, then the free text: what the model reads and the analysis keeps.

    The front builds the same text (front/src/lib/concerns.ts) to tell whether the latest
    analysis already covers what is saved.
    """
    labels = ", ".join(CONCERN_LABELS[c] for c in CONCERN_LABELS if c in concerns)
    return "\n".join(part for part in (labels, note.strip()) if part)


def utc_now() -> datetime:
    return datetime.now(UTC)
