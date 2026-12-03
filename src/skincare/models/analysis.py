"""An analysis: product sheets, causes, reviews and adjustments."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, computed_field, field_validator
from pydantic.json_schema import SkipJsonSchema

from skincare.models.common import DAY_LABELS, DAYS, Day, Moment, utc_now

Priority = Literal["haute", "moyenne", "basse"]


class ProductInfo(BaseModel):
    """What the agent found online about one product."""

    name: str
    # TAC-174 adds the other categories (other cosmetics, medicines, not a cosmetic).
    category: Literal["soin", "ambigu", "introuvable"] = Field(
        "soin",
        description="« introuvable » si aucune source ne décrit ce produit précis ; "
        "« ambigu » si le libellé peut désigner plusieurs produits d'une marque ou d'une "
        "gamme (marque seule, gamme sans référence précise, ou marque + type générique "
        "comme « crème X » ou « nettoyant Y » : ne devine jamais le produit phare par "
        "défaut) ; « soin » uniquement si un produit précis est identifié sans doute.",
    )
    key_ingredients: list[str] = Field(default_factory=list)
    notes: str = ""
    sources: list[str] = Field(default_factory=list)
    # What the person typed, when the research settled on another name. Filled by the
    # code, never by the model: kept out of the schema the model answers.
    entered_name: SkipJsonSchema[str] = ""
    # Its sheet in the shared `products` cache (products.normalized), filled by the code.
    key: SkipJsonSchema[str] = ""


# The descriptions are part of the schema the model answers: it follows them more closely
# than the prompt, so the length limits of the result screen live here too.
SHORT_SENTENCE = "Une seule phrase, 25 mots au plus."


class Cause(BaseModel):
    label: str = Field(description="10 mots au plus, cite le produit ou le moment en cause.")
    likelihood: Literal["probable", "possible"] = "possible"
    detail: str = Field("", description="Le mécanisme. " + SHORT_SENTENCE)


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

    @field_validator("priority", mode="before")
    @classmethod
    def _known_priority(cls, value: object) -> object:
        value = str(value).strip().lower()
        return value if value in ("haute", "moyenne", "basse") else "moyenne"

    @computed_field
    @property
    def when(self) -> str:
        """ "Mardi soir", "Tous les matins"... for display and for the chat context."""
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
    # answer what the previous one was doing.
    kind: Literal["symptoms", "review"] = "symptoms"
    baseline_version: int | None = None  # the routine the symptoms were observed on
    routine_version: int
    created_at: datetime = Field(default_factory=utc_now)
    symptoms: str
    profile: str = ""  # free-text context: age, sex, location, skin type...
    # The week as it read when it was analysed. An analysis is already a snapshot of its
    # symptoms and its product sheets; keeping the routine too makes it readable on its
    # own, and lets a later review quote the routine that was blamed.
    routine_text: str = ""
    score: int = 0  # 0 = routine à revoir de fond en comble, 10 = rien à redire
    score_reason: str = ""  # what sets the score; empty before 03/12/2026
    headline: str = ""  # one glanceable sentence
    summary: str = ""
    products: list[ProductInfo] = Field(default_factory=list)
    # On a review: the causes of the baseline, which the review answers one by one.
    causes: list[Cause] = Field(default_factory=list)
    cause_reviews: list[CauseReview] = Field(default_factory=list)  # reviews only
    new_causes: list[Cause] = Field(default_factory=list)  # reviews only: what it adds
    adjustments: list[Adjustment] = Field(default_factory=list)
    # Reviews only: what the trial does better than the routine ("Ce que ça améliore").
    improvements: list[str] = Field(default_factory=list)
    # Reviews only: the score of the routine the trial is compared with, filled by the code.
    # Not SkipJsonSchema: the model answers `Review`, never `Analysis`, and the front's
    # types are generated from this schema.
    before_score: int | None = None

    @computed_field
    @property
    def verdict(self) -> Literal["Mieux", "Pas mieux", "Moins bien"] | None:
        """A trial against the routine: None when this is not a comparison."""
        if self.kind != "review" or self.before_score is None or self.level is None:
            return None
        if self.score > self.before_score:
            return "Mieux"
        return "Pas mieux" if self.score == self.before_score else "Moins bien"

    @computed_field
    @property
    def level(self) -> str | None:
        """None when there is no verdict: nothing was analysed."""
        if not self.products or (not self.score and not self.headline):
            return None
        if self.score < SCORE_ALERT:
            return "À revoir"
        return "Saine" if self.score >= SCORE_GOOD else "À ajuster"
