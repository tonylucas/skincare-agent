"""Week, moments and the clock, shared by every model."""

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


def utc_now() -> datetime:
    return datetime.now(UTC)
