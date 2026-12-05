"""The week and its versions, Mes produits, and what the person observes (`/context`)."""

from datetime import UTC, datetime

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator

from skincare.account import MAX_PRODUCTS, Account, names_in
from skincare.api.deps import DB
from skincare.api.errors import CodedError, validation_error
from skincare.api.limits import MAX_ITEMS, MAX_NAME, MAX_NOTE, MAX_TEXT, MAX_VERSIONS_PER_DAY
from skincare.models import DAYS, Concern, Day, DayRoutine

router = APIRouter()


class RoutineIn(BaseModel):
    days: dict[Day, DayRoutine]
    # A trial is evaluated apart, then adopted or abandoned.
    trial: bool = False
    # The routine version the week was edited from, None before the first save: a tab
    # left behind is refused rather than overwriting a newer routine.
    based_on: int | None

    @field_validator("days")
    @classmethod
    def _bounded(cls, days: dict[str, DayRoutine]) -> dict[str, DayRoutine]:
        # The routine text goes into every prompt, like the free text: same reason to cap.
        for routine in days.values():
            for moment in ("morning", "evening"):
                items = [i for i in routine.items(moment) if i.name.strip()]
                if len(items) > MAX_ITEMS or any(len(i.name) > MAX_NAME for i in items):
                    raise validation_error(
                        "routine_too_long", max_items=MAX_ITEMS, max_name=MAX_NAME
                    )
                for item in items:
                    item.name = item.name.strip()
                setattr(routine, moment, items)
        return days


class ProductIn(BaseModel):
    name: str = Field(min_length=1, max_length=MAX_NAME)

    @field_validator("name")
    @classmethod
    def _stripped(cls, name: str) -> str:
        if not name.strip():
            raise validation_error("product_name_empty")
        return name.strip()


class ContextIn(BaseModel):
    # The checked chips of "Ce que tu observes", and the free text that goes with them.
    concerns: list[Concern] = Field(default_factory=list, max_length=len(Concern.__args__))
    symptoms: str = Field("", max_length=MAX_NOTE)
    profile: str = Field("", max_length=MAX_TEXT)


# Response models: they put every shape the front reads into the OpenAPI schema, from
# which its TypeScript types are generated (`make types`).
class RoutineOut(BaseModel):
    version: int | None


def check_room(db: Account, names: set[str]) -> None:
    """Refuse a write that would take Mes produits past MAX_PRODUCTS."""
    # ponytail: read then write, two requests racing may pass 50 by a few; the rate
    # limit keeps it small. A trigger on user_products if it ever has to be exact.
    if len(set(db.owned_products()) | names) > MAX_PRODUCTS:
        raise CodedError(422, "too_many_products", max=MAX_PRODUCTS)


@router.put("/routine")
def save_routine(body: RoutineIn, db: DB) -> RoutineOut:
    """A new version, or `version: null` when the week is identical to the routine."""
    # All seven days, in order: a partial week would never compare equal to the routine.
    days = {day: body.days.get(day, DayRoutine()) for day in DAYS}
    db.refuse_stale_routine(body.based_on)
    # Every name of the week enters Mes produits, disabled ones too.
    check_room(db, names_in(days))
    # UTC, like the quotas' day. Deleted trials count: else create, delete, repeat.
    today = datetime.now(UTC).date()
    if sum(v.created_at.astimezone(UTC).date() == today for v in db.versions()) >= (
        MAX_VERSIONS_PER_DAY
    ):
        raise CodedError(429, "versions_per_day_exhausted", max=MAX_VERSIONS_PER_DAY)
    return RoutineOut(version=db.save_routine(days, body.trial))


@router.post("/routine/{number}/adopt", status_code=204)
def adopt_version(number: int, db: DB) -> None:
    """Make a version the routine: a trial, or an older routine to go back to."""
    if not db.adopt_version(number):
        raise CodedError(404, "not_found")


@router.delete("/routine/{number}", status_code=204)
def delete_trial(number: int, db: DB) -> None:
    """Abandon a trial: it stays in the database, out of every list. Numbers are kept."""
    version = db.version(number)
    if version is None:
        raise CodedError(404, "not_found")
    if version.adopted_at is not None or not db.delete_trial(number):
        raise CodedError(409, "only_trials_deletable")


@router.post("/products", status_code=204)
def own_product(body: ProductIn, db: DB) -> None:
    """Add a product to Mes produits without putting it in a routine."""
    check_room(db, {body.name})
    db.own_product(body.name)
    db.link_products({body.name})


@router.delete("/products", status_code=204)
def disown_product(name: str, db: DB) -> None:
    """Remove a product from Mes produits; one still in the routine or a trial stays."""
    if name in db.products_in_use():
        raise CodedError(409, "product_in_use")
    db.disown_product(name)


@router.put("/context", status_code=204)
def save_context(body: ContextIn, db: DB) -> None:
    # Health data: never stored before the consent, which the front asks for in the form.
    has_any = body.concerns or body.symptoms.strip() or body.profile.strip()
    if has_any and not db.health_consent:
        raise CodedError(403, "consent_required")
    # Adults only. A session without an account may save it before declaring its date; a
    # date under 18 then wipes it (Account.set_birth_date).
    if has_any and not (db.anonymous and db.birth_date() is None):
        db.refuse_under_18()
    db.write_context(body.symptoms, body.profile, list(dict.fromkeys(body.concerns)))
