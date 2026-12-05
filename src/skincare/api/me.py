"""The account itself: its export, birth date, language, and the take-over of a guest session."""

import logging
from datetime import date

from fastapi import APIRouter
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator

from skincare import account, chat, supa
from skincare.api.deps import DB, Member
from skincare.api.errors import CodedError, validation_error
from skincare.models import Language, Store

logger = logging.getLogger(__name__)

router = APIRouter()


class BirthDateIn(BaseModel):
    # The table's check holds 1900 < date <= its own (UTC) day; today is refused too, since
    # Paris is ahead of UTC and a newborn is never an account.
    birth_date: date = Field(gt=date(1900, 1, 1))

    @field_validator("birth_date")
    @classmethod
    def _past(cls, born: date) -> date:
        if born >= account.today():
            raise validation_error("birth_date_invalid")
        return born


class LanguageIn(BaseModel):
    language: Language


class GuestIn(BaseModel):
    # The access token of the anonymous session that was open before signing in.
    guest_token: str = Field(min_length=1, max_length=4096)


@router.get("/export")
async def export(db: DB) -> Store:
    """The whole account in one document (GDPR portability); the screens read Supabase."""
    store = await run_in_threadpool(db.export)
    live = [v.version for v in store.versions if v.deleted_at is None]
    store.conversations = await chat.conversations(db.user_id, live)
    return store


@router.put("/account/birth-date", status_code=204)
def set_birth_date(body: BirthDateIn, db: DB) -> None:
    """Declared once, with the e-mail at account creation: 400 once set."""
    db.set_birth_date(body.birth_date)


@router.put("/account/language", status_code=204)
def set_language(body: LanguageIn, db: DB) -> None:
    """The language the app and the model speak, one of those the front has a file for."""
    db.write_language(body.language)


@router.post("/account/take-over", status_code=204)
def take_over(body: GuestIn, db: Member) -> None:
    """After signing in from an anonymous session: keep what it entered (Account.take_over)."""
    try:
        guest = supa.from_access_token(body.guest_token)
    except Exception:
        logger.info("Jeton de la session sans compte refusé.", exc_info=True)
        raise CodedError(422, "guest_session_expired") from None
    # Holding the token proves it is the caller's own session; a real account never merges.
    if not guest.anonymous:
        raise CodedError(422, "not_a_guest_session")
    db.take_over(guest)
