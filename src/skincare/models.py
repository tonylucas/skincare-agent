"""Domain models. The whole store is serialized as JSON into the browser localStorage."""

from __future__ import annotations

from datetime import UTC, datetime

from pydantic import BaseModel, Field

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
MOMENT_LABELS: dict[str, str] = {"morning": "Matin", "evening": "Soir"}


def _now() -> datetime:
    return datetime.now(UTC)


class DayRoutine(BaseModel):
    """Free-text products used on a single day, morning and evening."""

    morning: str = ""
    evening: str = ""


def _empty_week() -> dict[str, DayRoutine]:
    return {day: DayRoutine() for day in DAYS}


class RoutineVersion(BaseModel):
    version: int
    created_at: datetime = Field(default_factory=_now)
    days: dict[str, DayRoutine] = Field(default_factory=_empty_week)

    def products(self) -> list[str]:
        """Distinct non-empty product entries across the week."""
        seen: dict[str, None] = {}
        for day in DAYS:
            routine = self.days.get(day, DayRoutine())
            for text in (routine.morning, routine.evening):
                for line in text.splitlines():
                    name = line.strip(" -•\t")
                    if name:
                        seen.setdefault(name, None)
        return list(seen)

    def as_text(self) -> str:
        """Human-readable week, used as agent context."""
        lines = []
        for day in DAYS:
            routine = self.days.get(day, DayRoutine())
            lines.append(
                f"{DAY_LABELS[day]} — matin: {routine.morning.strip() or 'rien'}"
                f" | soir: {routine.evening.strip() or 'rien'}"
            )
        return "\n".join(lines)


class ProductInfo(BaseModel):
    """What the agent found online about one product."""

    name: str
    key_ingredients: list[str] = Field(default_factory=list)
    notes: str = ""
    sources: list[str] = Field(default_factory=list)


class Adjustment(BaseModel):
    target: str  # e.g. "Lundi soir" or "Toute la semaine"
    change: str
    reason: str
    priority: str = "moyenne"  # "haute" | "moyenne" | "basse"


# Anything below this is shown as a problem, above it as a healthy routine.
SCORE_ALERT = 5
SCORE_GOOD = 8


class Analysis(BaseModel):
    routine_version: int
    created_at: datetime = Field(default_factory=_now)
    symptoms: str
    profile: str = ""  # free-text context: age, sex, location, skin type...
    score: int = 0  # 0 = routine à revoir de fond en comble, 10 = rien à redire
    headline: str = ""  # one glanceable sentence
    summary: str = ""
    products: list[ProductInfo] = Field(default_factory=list)
    causes: list[str] = Field(default_factory=list)
    adjustments: list[Adjustment] = Field(default_factory=list)


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    created_at: datetime = Field(default_factory=_now)


class Conversation(BaseModel):
    """Questions asked about one routine version, kept across sessions."""

    routine_version: int
    messages: list[ChatMessage] = Field(default_factory=list)


class Store(BaseModel):
    """Everything persisted in localStorage under a single key."""

    versions: list[RoutineVersion] = Field(default_factory=list)
    analyses: list[Analysis] = Field(default_factory=list)
    conversations: list[Conversation] = Field(default_factory=list)
    symptoms: str = ""
    profile: str = ""

    def current(self) -> RoutineVersion:
        """Latest version, or a throwaway V1 that is only persisted on the first save."""
        return self.versions[-1] if self.versions else RoutineVersion(version=1)

    def save_version(self, days: dict[str, DayRoutine]) -> RoutineVersion | None:
        """Append a new version unless the content is identical to the latest one."""
        if self.versions and self.versions[-1].days == days:
            return None
        version = RoutineVersion(version=len(self.versions) + 1, days=days)
        self.versions.append(version)
        return version

    def get_version(self, number: int) -> RoutineVersion | None:
        return next((v for v in self.versions if v.version == number), None)

    def analyses_for(self, version: int) -> list[Analysis]:
        return [a for a in self.analyses if a.routine_version == version]

    def messages_for(self, version: int) -> list[ChatMessage]:
        """Read-only: never creates a conversation just by looking at one."""
        found = next((c for c in self.conversations if c.routine_version == version), None)
        return found.messages if found else []

    def add_message(self, version: int, role: str, content: str) -> ChatMessage:
        conversation = next((c for c in self.conversations if c.routine_version == version), None)
        if conversation is None:
            conversation = Conversation(routine_version=version)
            self.conversations.append(conversation)
        message = ChatMessage(role=role, content=content)
        conversation.messages.append(message)
        return message
