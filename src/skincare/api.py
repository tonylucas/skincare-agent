"""HTTP API for the React/Expo front. A refusal carries a code the front translates, and
its French text as a fallback (`error_texts`).

The front reads straight from Supabase, but every write comes through here: logged-in
users only read, so the API's length limits and quotas cannot be bypassed.
"""

import asyncio
import logging
import os
import threading
import time
from collections import deque
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from typing import Annotated, Literal

import sentry_sdk
from ag_ui.core import (
    EventType,
    MessagesSnapshotEvent,
    RunAgentInput,
    RunErrorEvent,
    RunFinishedEvent,
    RunStartedEvent,
    UserMessage,
)
from ag_ui.encoder import EventEncoder
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, field_validator
from pydantic_core import PydanticCustomError
from sentry_sdk.integrations.logging import LoggingIntegration

from skincare import account, chat, prompts, supa
from skincare.account import MAX_PRODUCTS, Account, Refused, names_in
from skincare.error_texts import FRENCH, french

# Before the agent imports the Langfuse SDK: its client is a singleton built from the
# environment on first import, and one built without keys stays disabled for the process.
load_dotenv()
from skincare import jobs
from skincare.llm import Models, get_models, paused
from skincare.models import DAYS, AnalysisJob, Concern, Day, DayRoutine, Language, Store

logger = logging.getLogger(__name__)

# Errors and latency of the API; the model's calls are Langfuse's. No-op without
# SENTRY_DSN (tests, local). Health data must never leave, and a dict collects every
# category not listed: bodies, query strings (DELETE /products?name=), frame locals
# (they hold the symptoms) and the LangChain prompts are all off. A logged error
# (a job failed in the background, never raised) is an event; log lines are not
# shipped as Sentry logs. A message carries no stack trace: the 422 one would only
# show FastAPI's handler.
sentry_sdk.init(
    integrations=[LoggingIntegration(level=None, event_level=logging.ERROR)],
    attach_stacktrace=False,
    data_collection={
        "user_info": False,
        "cookies": {"mode": "off"},
        "http_headers": {"request": {"mode": "off"}},
        "http_bodies": [],
        "url_query_params": {"mode": "off"},
        "gen_ai": {"inputs": False, "outputs": False},
        "database_query_data": False,
        "stack_frame_variables": False,
    },
    traces_sample_rate=0.1,
)

# Free text ends up in every prompt: the cap is on the bill as much as on abuse.
MAX_TEXT = 2000
MAX_NOTE = 500  # the free text added to the concern chips
MAX_NAME = 120
MAX_ITEMS = 40  # per moment, the same ceiling as the products researched per analysis
# What fills the database without spending the model, with MAX_PRODUCTS.
MAX_VERSIONS_PER_DAY = 10  # trials included, deleted ones too
# A full week at the field limits stays under 100 KB; anything bigger is not from the app,
# and is refused before it is read whole into the 512 MB machine.
MAX_BODY = 256 * 1024
# The suggestion engine sends the whole conversation, sheets read included, which the
# route ignores (it reads the stored thread): a long thread must not turn it into a 413.
# ponytail: a fixed larger cap; a streaming parser that skips `messages` if threads grow past it.
MAX_SUGGESTIONS_BODY = 4 * 1024 * 1024
# Requests per minute: far above a person tapping through the app, far below a script.
# The daily quotas bound the model; this bounds the writes and the Supabase calls.
PER_ACCOUNT = 30
PER_IP = 120
WINDOW = 60.0


@asynccontextmanager
async def lifespan(app: FastAPI):
    # A restart killed whatever ran in the background: close those jobs, or their owners
    # stay blocked by the one-running-analysis index. Only on Fly (which sets
    # FLY_MACHINE_ID): a local API shares the production database, and its sweep would
    # fail the live runs of every account.
    if os.getenv("FLY_MACHINE_ID"):
        try:
            supa.interrupt_running_jobs(jobs.INTERRUPTED)
        except Exception:
            # Never block the startup on it: the stale check in jobs.start is the fallback.
            logger.exception("Impossible de clore les analyses interrompues.")
    async with chat.history_store():
        yield


app = FastAPI(title="Skincare API", lifespan=lifespan)


class CodedError(HTTPException):
    """A refusal of the API itself (session, request rate, shape), rendered like a
    `Refused`: a code of `error_texts` for the front to translate, its French text as
    `detail`. An HTTPException still, so one raised while the body is read stays itself."""

    def __init__(self, status_code: int, code: str, **params):
        super().__init__(status_code, french(code, **params))
        self.code, self.params = code, params


def refusal_body(message: str, code: str, params: dict) -> dict:
    """`detail` (the French text, for an old client), `code`, and `params` when it has blanks."""
    return {"detail": message, "code": code} | ({"params": params} if params else {})


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, error: RequestValidationError):
    """A request the schema refuses: the front, typed from the OpenAPI, never sends one,
    so it is a front bug (or a script). Unlike a refused action (`HTTPException` 422),
    it goes to Sentry, one issue per route and fields, without the input: it may be
    health data."""
    route = getattr(request.scope.get("route"), "path", request.url.path)
    fields = sorted({".".join(map(str, e["loc"])) + f" ({e['type']})" for e in error.errors()})
    with sentry_sdk.new_scope() as scope:
        scope.fingerprint = ["invalid-request", route, *fields]
        sentry_sdk.capture_message(
            f"Requête refusée par le schéma : {route} {', '.join(fields)}", level="warning"
        )
    return await request_validation_exception_handler(request, error)


@app.exception_handler(CodedError)
def coded_error(request, error: CodedError):
    return JSONResponse(
        status_code=error.status_code, content=refusal_body(error.detail, error.code, error.params)
    )


@app.exception_handler(Refused)
def refused(request, error: Refused):
    """A refusal from the domain (the jobs, the quotas), rendered like a CodedError."""
    return JSONResponse(
        status_code=error.status, content=refusal_body(error.message, error.code, error.params)
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.environ.get("SKINCARE_CORS_ORIGINS", "http://localhost:8081").split(",")
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


class BodyLimit:
    """Counts the body as it arrives: a chunked request has no Content-Length to trust."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        received = 0
        limit = MAX_SUGGESTIONS_BODY if scope.get("path") == "/copilotkit/suggestions" else MAX_BODY

        async def bounded():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > limit:
                logger.warning("Corps refusé : plus de %d octets sur %s.", limit, scope["path"])
                raise CodedError(413, "body_too_large")
            return message

        await self.app(scope, bounded if scope["type"] == "http" else receive, send)


app.add_middleware(BodyLimit)

_hits: dict[str, deque[float]] = {}
_hits_lock = threading.Lock()


def allow(key: str, limit: int) -> bool:
    """Sliding window over the last minute; True books the request."""
    # ponytail: in process memory, right for the single Fly machine; a shared store
    # (a Postgres table) once there are several.
    now = time.monotonic()
    with _hits_lock:
        if len(_hits) > 10_000:  # forget the idle keys, or the dict grows with every IP
            for idle in [k for k, h in _hits.items() if h[-1] <= now - WINDOW]:
                del _hits[idle]
        hits = _hits.setdefault(key, deque())
        while hits and hits[0] <= now - WINDOW:
            hits.popleft()
        if len(hits) >= limit:
            return False
        hits.append(now)
        return True


def throttle(key: str, limit: int) -> None:
    if not allow(key, limit):
        logger.warning("Débit dépassé : %s.", key)
        raise CodedError(429, "rate_limited")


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


def check_room(db: Account, names: set[str]) -> None:
    """Refuse a write that would take Mes produits past MAX_PRODUCTS."""
    # ponytail: read then write, two requests racing may pass 50 by a few; the rate
    # limit keeps it small. A trigger on user_products if it ever has to be exact.
    if len(set(db.owned_products()) | names) > MAX_PRODUCTS:
        raise CodedError(422, "too_many_products", max=MAX_PRODUCTS)


def validation_error(code: str, **params) -> PydanticCustomError:
    """A validator's refusal: the 422's `detail[].type` is the code, `msg` its French text
    and `ctx` its params."""
    return PydanticCustomError(code, FRENCH[code], params or None)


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


class AnalysisIn(BaseModel):
    kind: Literal["symptoms", "review"]
    # The version a review evaluates (a trial, say); the routine when absent. Symptoms are
    # always analysed on the routine: it is what the person lives with.
    routine_version: int | None = None
    # The newest analysis the person has seen, None before the first one.
    after: str | None


class ResumeIn(BaseModel):
    # Each product the paused job asks about, by the name typed: its full name, or None to
    # take it off the routine.
    products: dict[str, Annotated[str, Field(max_length=MAX_NAME)] | None]

    @field_validator("products")
    @classmethod
    def _named(cls, products: dict[str, str | None]) -> dict[str, str | None]:
        named = {old: new.strip() if new is not None else None for old, new in products.items()}
        if any(new is not None and new in ("", old) for old, new in named.items()):
            raise validation_error("product_full_name_required")
        return named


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


class GuestIn(BaseModel):
    # The access token of the anonymous session that was open before signing in.
    guest_token: str = Field(min_length=1, max_length=4096)


# Response models: they put every shape the front reads into the OpenAPI schema, from
# which its TypeScript types are generated (`make types`).
class RoutineOut(BaseModel):
    version: int | None


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/export")
async def export(db: DB) -> Store:
    """The whole account in one document (GDPR portability); the screens read Supabase."""
    store = await run_in_threadpool(db.export)
    live = [v.version for v in store.versions if v.deleted_at is None]
    store.conversations = await chat.conversations(db.user_id, live)
    return store


@app.put("/routine")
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


@app.post("/routine/{number}/adopt", status_code=204)
def adopt_version(number: int, db: DB) -> None:
    """Make a version the routine: a trial, or an older routine to go back to."""
    if not db.adopt_version(number):
        raise CodedError(404, "not_found")


@app.delete("/routine/{number}", status_code=204)
def delete_trial(number: int, db: DB) -> None:
    """Abandon a trial: it stays in the database, out of every list. Numbers are kept."""
    version = db.version(number)
    if version is None:
        raise CodedError(404, "not_found")
    if version.adopted_at is not None or not db.delete_trial(number):
        raise CodedError(409, "only_trials_deletable")


@app.post("/products", status_code=204)
def own_product(body: ProductIn, db: DB) -> None:
    """Add a product to Mes produits without putting it in a routine."""
    check_room(db, {body.name})
    db.own_product(body.name)
    db.link_products({body.name})


@app.delete("/products", status_code=204)
def disown_product(name: str, db: DB) -> None:
    """Remove a product from Mes produits; one still in the routine or a trial stays."""
    if name in db.products_in_use():
        raise CodedError(409, "product_in_use")
    db.disown_product(name)


@app.put("/context", status_code=204)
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


@app.put("/account/birth-date", status_code=204)
def set_birth_date(body: BirthDateIn, db: DB) -> None:
    """Declared once, with the e-mail at account creation: 400 once set."""
    db.set_birth_date(body.birth_date)


class LanguageIn(BaseModel):
    language: Language


@app.put("/account/language", status_code=204)
def set_language(body: LanguageIn, db: DB) -> None:
    """The language the app and the model speak, one of those the front has a file for."""
    db.write_language(body.language)


@app.post("/account/take-over", status_code=204)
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


@app.post("/analyses", status_code=202)
def analyse(
    body: AnalysisIn, db: Member, models: AIModels, background: BackgroundTasks
) -> AnalysisJob:
    """Start an analysis: the job is returned at once, its row tracks the run."""
    return jobs.start(db, body.kind, body.routine_version, body.after, models, background.add_task)


@app.post("/analyses/{job_id}/resume", status_code=202)
def resume(
    job_id: str, body: ResumeIn, db: Member, models: AIModels, background: BackgroundTasks
) -> AnalysisJob:
    """Resume a paused analysis once its unclear products are named or removed: no new
    credit, the one booked at the start covers it. It may pause again."""
    return jobs.resume(db, job_id, body.products, models, background.add_task)


@app.post("/analyses/{job_id}/abandon", status_code=204)
def abandon(job_id: str, db: DB) -> None:
    """Leave a paused analysis: its credit is not given back, the research was paid for."""
    db.abandon_jobs(job_id)


# -- the chat, over AG-UI ----------------------------------------------------------------
# Called by the CopilotKit runtime (copilot/), which forwards the person's JWT; never by
# the browser itself, hence out of the OpenAPI schema. A refusal is a RUN_ERROR event with
# a code and its French text, not an HTTP error: through the runtime, an HTTP status only
# reaches the front as an unreadable "HTTP 4xx" error.


def _refusal(input: RunAgentInput, error: HTTPException | Refused):
    message = error.message if isinstance(error, Refused) else error.detail
    code, params = getattr(error, "code", "failed"), getattr(error, "params", {})

    async def events():
        yield RunStartedEvent(
            type=EventType.RUN_STARTED, thread_id=input.thread_id, run_id=input.run_id
        )
        # `params`, an extra field AG-UI events accept, only when the text has blanks.
        extra = {"params": params} if params else {}
        yield RunErrorEvent(type=EventType.RUN_ERROR, message=message, code=code, **extra)

    return events()


def _stream(request: Request, input: RunAgentInput, events) -> StreamingResponse:
    """Server-sent events, the run in a task of its own: when the person stops it (the
    runtime closes the request), the task is cancelled, the model call with it. Closing
    the response alone would leave LangGraph running in the background. A failure ends the
    run with a RUN_ERROR, never a silent close."""
    encoder = EventEncoder(accept=request.headers.get("accept"))

    async def body():
        queue: asyncio.Queue = asyncio.Queue()

        async def produce():
            started = False
            try:
                async for event in events:
                    started = started or event.type == EventType.RUN_STARTED
                    await queue.put(event)
            except Exception:
                logger.exception("Le flux du chat a échoué.")
                if not started:
                    await queue.put(
                        RunStartedEvent(
                            type=EventType.RUN_STARTED,
                            thread_id=input.thread_id,
                            run_id=input.run_id,
                        )
                    )
                await queue.put(
                    RunErrorEvent(type=EventType.RUN_ERROR, message=chat.FAILED, code="failed")
                )
            finally:
                queue.put_nowait(None)

        task = asyncio.create_task(produce())
        try:
            while (event := await queue.get()) is not None:
                yield encoder.encode(event)
        finally:
            task.cancel()

    return StreamingResponse(body(), media_type=encoder.get_content_type())


def _chat_member(request: Request, authorization: str) -> Account:
    """The caller, as the routes' dependencies check it, plus a real account and an age."""
    db = get_account(get_db(request, authorization))
    if db.anonymous:
        raise CodedError(403, "signup_required")
    return db


def _question(input: RunAgentInput) -> UserMessage:
    """The last message only, her question: the thread's history is the server's, and
    anything else sent (an invented answer, a tool result) is not to be trusted."""
    last = input.messages[-1] if input.messages else None
    text = last.content if last is not None and last.role == "user" else None
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        raise CodedError(422, "invalid", max=MAX_TEXT)
    # Framed like every other text she types: data for the model, masked in Langfuse.
    return UserMessage(id=last.id, role="user", content=prompts.quote(text.strip()))


@app.post("/copilotkit/chat", include_in_schema=False)
async def chat_run(
    input: RunAgentInput,
    request: Request,
    models: AIModels,
    authorization: Annotated[str, Header()] = "",
) -> StreamingResponse:
    def check():
        db = _chat_member(request, authorization)
        if paused():
            raise CodedError(503, "paused")
        version, latest = chat.thread(db, input.thread_id)
        # Adults only, by the declared birth date (docs/GUARDRAILS.md).
        db.refuse_under_18()
        question = _question(input)
        db.book("chat_messages")
        return db, version, latest, question

    try:
        db, version, latest, question = await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    # Her question only: no tools, state, context or props of the browser's. The bridge
    # would put the context in the system prompt and the props in the graph's input.
    run = input.model_copy(
        update={
            "messages": [question],
            "tools": [],
            "state": {},
            "context": [],
            "forwarded_props": {},
            "resume": None,
        }
    )
    return _stream(
        request, input, chat.answer(db, models.chat, version, latest, run, models.research)
    )


@app.post("/copilotkit/chat/history", include_in_schema=False)
async def chat_history(
    input: RunAgentInput, request: Request, authorization: Annotated[str, Header()] = ""
) -> StreamingResponse:
    """A thread's messages, read when the chat opens (the runtime's `connect`): free, so
    neither the quota nor the kill switch applies."""

    def check():
        db = _chat_member(request, authorization)
        chat.thread(db, input.thread_id)
        db.refuse_under_18()

    try:
        await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    messages = await chat.history(input.thread_id)

    async def events():
        ids = {"thread_id": input.thread_id, "run_id": input.run_id}
        yield RunStartedEvent(type=EventType.RUN_STARTED, **ids)
        yield MessagesSnapshotEvent(type=EventType.MESSAGES_SNAPSHOT, messages=messages)
        yield RunFinishedEvent(type=EventType.RUN_FINISHED, **ids)

    return _stream(request, input, events())


class ThreadIn(BaseModel):
    thread_id: str = Field(alias="threadId", max_length=200)


@app.post("/copilotkit/thread", status_code=204, include_in_schema=False)
def chat_thread_owner(
    body: ThreadIn, request: Request, authorization: Annotated[str, Header()] = ""
) -> None:
    """204 when the thread is the caller's. The runtime asks before it lets a run, a
    reconnection or a stop through: its runner finds a run by thread id alone, so a stop
    would otherwise reach another person's answer without the API ever seeing it."""
    chat.own(_chat_member(request, authorization), body.thread_id)


@app.post("/copilotkit/suggestions", include_in_schema=False)
async def chat_suggestions(
    input: RunAgentInput,
    request: Request,
    models: AIModels,
    authorization: Annotated[str, Header()] = "",
) -> StreamingResponse:
    """The follow-up questions under the last answer: their own quota (one short call
    per answer), on a throwaway thread, but never while the chat is paused. They read the
    conversation's own thread (the front's `chatThread` property), checked like the chat's."""

    def check():
        db = _chat_member(request, authorization)
        db.refuse_under_18()
        if paused():
            raise CodedError(503, "paused")
        props = input.forwarded_props if isinstance(input.forwarded_props, dict) else {}
        thread_id = props.get("chatThread")
        thread_id = thread_id if isinstance(thread_id, str) else ""
        chat.thread(db, thread_id)
        return db, thread_id

    try:
        db, thread_id = await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    return _stream(request, input, chat.suggest(db, models.chat, input, thread_id, MAX_TEXT))
