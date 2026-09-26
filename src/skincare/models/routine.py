"""The weekly routine and its versions."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from skincare.models.common import DAY_LABELS, DAYS, MOMENTS, utc_now


class RoutineItem(BaseModel):
    """One product tag. Disabled stays in the routine but is not used that day."""

    name: str
    active: bool = True


def _as_items(value: object) -> list[RoutineItem]:
    """Accept the legacy one-product-per-line text so saved routines keep loading."""
    if isinstance(value, str):
        return [
            RoutineItem(name=line.strip(" -•\t"))
            for line in value.splitlines()
            if line.strip(" -•\t")
        ]
    return value


class DayRoutine(BaseModel):
    """Products used on a single day, morning and evening."""

    morning: list[RoutineItem] = Field(default_factory=list)
    evening: list[RoutineItem] = Field(default_factory=list)

    _coerce = field_validator("morning", "evening", mode="before")(_as_items)

    def items(self, moment: str) -> list[RoutineItem]:
        return getattr(self, moment)

    def active_names(self, moment: str) -> list[str]:
        return [item.name for item in getattr(self, moment) if item.active]


def _empty_week() -> dict[str, DayRoutine]:
    return {day: DayRoutine() for day in DAYS}


class RoutineVersion(BaseModel):
    version: int
    created_at: datetime = Field(default_factory=utc_now)
    days: dict[str, DayRoutine] = Field(default_factory=_empty_week)

    def products(self) -> list[str]:
        """Distinct names of the products actually used this week, disabled ones aside."""
        seen: dict[str, None] = {}
        for day in DAYS:
            routine = self.days.get(day, DayRoutine())
            for moment in MOMENTS:
                for name in routine.active_names(moment):
                    seen.setdefault(name, None)
        return list(seen)

    def rename(self, old: str, new: str) -> bool:
        """Adopt the name found online. Renaming is not a routine change: same version."""
        changed = False
        for routine in self.days.values():
            for moment in MOMENTS:
                for item in routine.items(moment):
                    if item.name == old and old != new:
                        item.name = new
                        changed = True
        return changed

    def as_text(self) -> str:
        """Human-readable week, used as agent context."""
        lines = []
        for day in DAYS:
            routine = self.days.get(day, DayRoutine())
            lines.append(
                f"{DAY_LABELS[day]} — matin: {', '.join(routine.active_names('morning')) or 'rien'}"
                f" | soir: {', '.join(routine.active_names('evening')) or 'rien'}"
            )
        return "\n".join(lines)
