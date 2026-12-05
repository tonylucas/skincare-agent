"""Who is calling: the caller's `Account`, within their request rate, as route dependencies."""

import logging
from typing import Annotated

import sentry_sdk
from fastapi import Depends, Header, Request

from skincare import supa
from skincare.account import Account
from skincare.api.errors import CodedError
from skincare.api.limits import PER_ACCOUNT, PER_IP, throttle
from skincare.llm import Models, get_models

logger = logging.getLogger(__name__)


def get_db(request: Request, authorization: Annotated[str, Header()] = "") -> Account:
    """The Supabase client of the caller, carrying their JWT so RLS partitions the data."""
    # Before the token check: each one is a call to Supabase auth. Fly sets the header
    # itself, a client cannot forge it.
    ip = request.headers.get("fly-client-ip") or (request.client and request.client.host)
    throttle(f"ip:{ip}", PER_IP)
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise CodedError(401, "unauthenticated")
    try:
        db = supa.from_access_token(token)
    except Exception:
        logger.info("Jeton d'accès refusé.", exc_info=True)
        raise CodedError(401, "session_expired") from None
    # The account id only, set explicitly (user_info stays off: no IP, no email): the
    # same id as the Langfuse traces, to go from an error to the person's analyses.
    sentry_sdk.set_user({"id": db.user_id})
    return db


def get_account(db: Annotated[Account, Depends(get_db)]) -> Account:
    """The caller, within their request rate: one account may come from many IPs."""
    throttle(f"user:{db.user_id}", PER_ACCOUNT)
    return db


DB = Annotated[Account, Depends(get_account)]


def get_member(db: DB) -> Account:
    """The caller, provided they have a real account: an anonymous one never spends the model."""
    if db.anonymous:
        raise CodedError(403, "signup_required_for_analysis")
    return db


Member = Annotated[Account, Depends(get_member)]
AIModels = Annotated[Models, Depends(get_models)]
