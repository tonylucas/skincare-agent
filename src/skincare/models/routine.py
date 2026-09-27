"""The weekly routine and its versions."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from skincare.models.common import DAY_LABELS, DAYS, MOMENTS, utc_now


class RoutineItem(BaseModel):
    """One product tag. Disabled stays in the routine but is not used that day."""

    name: str
    active: bool = True


class DayRoutine(BaseModel):
    """Products used on a single day, morning and evening."""

    morning: list[RoutineItem] = Field(default_factory=list)
    evening: list[RoutineItem] = Field(default_factory=list)

    def items(self, moment: str) -> list[RoutineItem]:
        return getattr(self, moment)

    def active_names(self, moment: str) -> list[str]:
        return [item.name for item in getattr(self, moment) if item.active]


def _empty_week() -> dict[str, DayRoutine]:
    return {day: DayRoutine() for day in DAYS}


class RoutineVersion(BaseModel):
    version: int
    created_at: datetime = Field(default_factory=utc_now)
    # When it became the routine, None for a trial; a deleted trial stays in the export.
    adopted_at: datetime | None = None
    deleted_at: datetime | None = None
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
        """Adopt the name found online. Renaming is not a routine change: same version.

        A moment already holding `new` (the same product typed two ways) loses `old`: a
        name appears once per moment, the front keys its rows on it.
        """
        changed = False
        for routine in self.days.values():
            for moment in MOMENTS:
                items = routine.items(moment)
                if old == new or all(item.name != old for item in items):
                    continue
                changed = True
                if any(item.name == new for item in items):
                    items[:] = [item for item in items if item.name != old]
                else:
                    for item in items:
                        if item.name == old:
                            item.name = new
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
