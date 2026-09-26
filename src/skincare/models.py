"""Domain models. The whole store is serialized as JSON into the SQLite file."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, Field, computed_field, field_validator
from pydantic.json_schema import SkipJsonSchema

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
Priority = Literal["haute", "moyenne", "basse"]
MOMENT_LABELS: dict[str, str] = {"morning": "Matin", "evening": "Soir"}


def _now() -> datetime:
    return datetime.now(UTC)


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
    created_at: datetime = Field(default_factory=_now)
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


class ProductInfo(BaseModel):
    """What the agent found online about one product."""

    name: str
    key_ingredients: list[str] = Field(default_factory=list)
    notes: str = ""
    sources: list[str] = Field(default_factory=list)
    # What the person typed, when the research settled on another name. Filled by the
    # code, never by the model: kept out of the schema the model answers.
    entered_name: SkipJsonSchema[str] = ""


# The descriptions are part of the schema the model answers: it follows them more closely
# than the prompt, so the length limits of the result screen live here too.
SHORT_SENTENCE = "Une seule phrase, 25 mots au plus."


class Cause(BaseModel):
    label: str = Field(description="10 mots au plus, cite le produit ou le moment en cause.")
    likelihood: Literal["probable", "possible"] = "possible"
    detail: str = Field("", description="Le mécanisme. " + SHORT_SENTENCE)


def _as_cause(value: object) -> object:
    """Analyses recorded before causes were structured hold plain sentences."""
    return {"label": value} if isinstance(value, str) else value


REVIEW_LABELS: dict[str, str] = {
    "corrigée": "Corrigée",
    "partielle": "En partie",
    "intacte": "Toujours là",
}


# Computed fields below are serialized for the API's front, which must not re-implement
# display rules. They stay out of the validation schema, hence out of what the model answers.
class CauseReview(BaseModel):
    """How a new routine answers one cause found on the routine it replaces."""

    label: str = Field(description="Le libellé de la cause de départ, recopié tel quel.")
    status: Literal["corrigée", "partielle", "intacte"]
    detail: str = Field("", description="Ce que la nouvelle routine change. " + SHORT_SENTENCE)

    @computed_field
    @property
    def status_label(self) -> str:
        return REVIEW_LABELS[self.status]


class Adjustment(BaseModel):
    priority: Priority = "moyenne"
    days: list[Day] = Field(
        default_factory=list, description="Jours visés ; vide = toute la semaine."
    )
    moment: Moment = "both"
    change: str = Field(
        description="Une seule action, à l'impératif et en tutoyant, 15 mots au plus."
    )
    reason: str = Field(description="Pourquoi. " + SHORT_SENTENCE)
    # Free text written by the model before days and moment existed ("Lundi soir"). Read
    # back for those analyses only, so kept out of the schema the model answers.
    target: SkipJsonSchema[str] = ""

    @field_validator("priority", mode="before")
    @classmethod
    def _known_priority(cls, value: object) -> object:
        value = str(value).strip().lower()
        return value if value in ("haute", "moyenne", "basse") else "moyenne"

    @computed_field
    @property
    def when(self) -> str:
        """ "Mardi soir", "Tous les matins"... for display and for the chat context."""
        if self.target:
            return self.target
        days = [day for day in DAYS if day in self.days]
        if len(days) in (0, len(DAYS)):
            return {"morning": "Tous les matins", "evening": "Tous les soirs"}.get(
                self.moment, "Toute la semaine"
            )
        names = [
            DAY_LABELS[day] if i == 0 else DAY_LABELS[day].lower() for i, day in enumerate(days)
        ]
        joined = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " et " + names[-1]
        suffix = {"morning": " matin", "evening": " soir", "both": " matin et soir"}[self.moment]
        return joined + suffix


# Anything below this is shown as a problem, above it as a healthy routine.
SCORE_ALERT = 5
SCORE_GOOD = 8


class Analysis(BaseModel):
    # "symptoms": what is this routine doing to my skin. "review": does this new routine
    # answer what the previous one was doing. Older analyses have no kind: they were all
    # of the first sort.
    kind: str = "symptoms"
    baseline_version: int | None = None  # the routine the symptoms were observed on
    routine_version: int
    created_at: datetime = Field(default_factory=_now)
    symptoms: str
    profile: str = ""  # free-text context: age, sex, location, skin type...
    # The week as it read when it was analysed. An analysis is already a snapshot of its
    # symptoms and its product sheets; keeping the routine too makes it readable on its
    # own, and lets a later review quote the routine that was blamed.
    routine_text: str = ""
    score: int = 0  # 0 = routine à revoir de fond en comble, 10 = rien à redire
    headline: str = ""  # one glanceable sentence
    summary: str = ""
    products: list[ProductInfo] = Field(default_factory=list)
    # On a review: the causes of the baseline, which the review answers one by one.
    causes: list[Cause] = Field(default_factory=list)
    cause_reviews: list[CauseReview] = Field(default_factory=list)  # reviews only
    new_causes: list[Cause] = Field(default_factory=list)  # reviews only: what it adds
    adjustments: list[Adjustment] = Field(default_factory=list)

    @field_validator("causes", "new_causes", mode="before")
    @classmethod
    def _structured_causes(cls, value: object) -> object:
        return [_as_cause(item) for item in value] if isinstance(value, list) else value

    @computed_field
    @property
    def level(self) -> str | None:
        """None when there is no verdict: nothing analysed, or recorded before the score."""
        if not self.products or (not self.score and not self.headline):
            return None
        if self.score < SCORE_ALERT:
            return "À revoir"
        return "Saine" if self.score >= SCORE_GOOD else "À ajuster"


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    created_at: datetime = Field(default_factory=_now)


class Conversation(BaseModel):
    """Questions asked about one routine version, kept across sessions."""

    routine_version: int
    messages: list[ChatMessage] = Field(default_factory=list)


class Store(BaseModel):
    """Everything persisted, as a single JSON blob."""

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

    def last_symptom_analysis(self) -> Analysis | None:
        """The most recent analysis of a routine actually being lived with.

        A review judges a routine against this one: its symptoms and its causes are the
        problem to be solved. A review of a review would judge a plan against a plan.
        """
        found = [a for a in self.analyses if a.kind != "review" and a.products]
        return max(found, key=lambda a: a.created_at) if found else None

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
