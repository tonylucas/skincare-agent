"""HTTP API for the React/Expo front. Messages meant for the person stay in French.

The front reads straight from Supabase, but every write comes through here: logged-in
users only read, so the API's length limits and quotas cannot be bypassed.
"""

import logging
import os
import re
import threading
import time
from collections import deque
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated, Literal

import sentry_sdk
from dotenv import load_dotenv
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from skincare import chat, supa
from skincare.account import MAX_PRODUCTS, Account, names_in

# Before the agent imports the Langfuse SDK: its client is a singleton built from the
# environment on first import, and one built without keys stays disabled for the process.
load_dotenv()
from skincare import jobs
from skincare.llm import get_llm
from skincare.models import DAYS, AnalysisJob, Concern, Day, DayRoutine, Store, describe_symptoms

logger = logging.getLogger(__name__)

# Errors and latency of the API; the model's calls are Langfuse's. No-op without
# SENTRY_DSN (tests, local). Health data must never leave, and a dict collects every
# category not listed: bodies, query strings (DELETE /products?name=), frame locals
# (they hold the symptoms) and the LangChain prompts are all off.
sentry_sdk.init(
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
# Requests per minute: far above a person tapping through the app, far below a script.
# The daily quotas bound the model; this bounds the writes and the Supabase calls.
PER_ACCOUNT = 30
PER_IP = 120
WINDOW = 60.0
# Error codes of a question the model's provider refuses: Azure's content filter, and
# the model's own cybersecurity classifier, which prompt injections trip.
REFUSAL_CODES = {"content_filter", "cyber_policy"}
# An age under 15 written as a number in the profile (docs/GUARDRAILS.md): 15 is the age
# of digital consent in France, and the service handles health data. Only the person's
# own age: "j'ai", "âge :", "âgé(e) de", or a line that starts with the age alone
# ("14 ans, peau mixte"). "Je vais avoir", "j'ai bientôt" or "presque" count up to 15
# (14 today). Not a duration or someone else's age: "depuis 14 ans", "ma fille de 12 ans",
# "depuis l'âge de 12 ans", "acné (5 ans)", "14 ans de routine". Run on the text
# lowercased, apostrophes straightened.
# ponytail: a regex sees digits only; "je suis en 4e" or "fille, 14 ans" mid-line wait for
# the model's refusal field (TAC-171).
MINOR_AGE = re.compile(
    r"^\s*(?:[1-9]|1[0-4])\s*ans\s*(?:[,.;:!?)]|$)"
    r"|(?:\bj'?\s?ai(?:\s+eu)?|\b[aâ]ge\s*:|\b[aâ]g(?:é|ée|ee)\s+de)\s*(?:[1-9]|1[0-4])\s*ans\b"
    r"(?!\s*(?:de\b|d'))"
    r"|(?:\bj'?\s?ai\s+(?:bient[oô]t|presque)|\bvais\s+(?:bient[oô]t\s+)?avoir)"
    r"\s*(?:[1-9]|1[0-5])\s*ans\b",
    re.MULTILINE,
)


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
    yield


app = FastAPI(title="Skincare API", lifespan=lifespan)


class CodedError(HTTPException):
    """An HTTPException whose body also carries a `code`, for statuses with several causes."""

    def __init__(self, status_code: int, detail: str, code: str):
        super().__init__(status_code, detail)
        self.code = code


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
        status_code=error.status_code, content={"detail": error.detail, "code": error.code}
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

        async def bounded():
            nonlocal received
            message = await receive()
            received += len(message.get("body", b""))
            if received > MAX_BODY:
                logger.warning("Corps refusé : plus de %d octets sur %s.", MAX_BODY, scope["path"])
                raise HTTPException(413, "Requête trop volumineuse.")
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
        raise CodedError(429, "Trop de requêtes. Réessaie dans une minute.", "rate_limited")


def get_db(request: Request, authorization: Annotated[str, Header()] = "") -> Account:
    """The Supabase client of the caller, carrying their JWT so RLS partitions the data."""
    # Before the token check: each one is a call to Supabase auth. Fly sets the header
    # itself, a client cannot forge it.
    ip = request.headers.get("fly-client-ip") or (request.client and request.client.host)
    throttle(f"ip:{ip}", PER_IP)
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Connexion requise.")
    try:
        return supa.from_access_token(token)
    except Exception:
        logger.info("Jeton d'accès refusé.", exc_info=True)
        raise HTTPException(401, "Session expirée, reconnecte-toi.") from None


def get_account(db: Annotated[Account, Depends(get_db)]) -> Account:
    """The caller, within their request rate: one account may come from many IPs."""
    throttle(f"user:{db.user_id}", PER_ACCOUNT)
    return db


DB = Annotated[Account, Depends(get_account)]


def get_member(db: DB) -> Account:
    """The caller, provided they have a real account: an anonymous one never spends the model."""
    if db.anonymous:
        raise CodedError(403, "Crée ton compte pour lancer une analyse.", "signup_required")
    return db


Member = Annotated[Account, Depends(get_member)]
LLM = Annotated[object, Depends(get_llm)]


def book(db: Account, kind: str) -> None:
    """Spend one unit of quota, or refuse the request with the reason the app shows."""
    reason = db.consume(kind)
    if reason == "global":
        # 503 like the kill switch; the code lets the front tell a busy day from a pause.
        raise CodedError(
            503, "Le service gratuit a atteint sa limite du jour. Reviens demain.", "service_busy"
        )
    if reason != "ok":
        noun = "analyses" if kind == "analyses" else "messages"
        raise HTTPException(
            429, f"Limite de {db.limits().get(kind, 0)} {noun} par jour atteinte. Reviens demain."
        )


def is_minor(profile: str) -> bool:
    return bool(MINOR_AGE.search(profile.lower().replace("’", "'").replace("‘", "'")))


def refuse_minor(profile: str) -> None:
    """Refuse analysis and chat to a profile stating an age under 15, before any quota."""
    if is_minor(profile):
        raise CodedError(
            422,
            "Le service est réservé aux personnes de 15 ans et plus : ton profil indique un âge "
            "plus jeune, l’analyse et le chat ne te sont pas ouverts. Si c’est une erreur, "
            "corrige ton profil.",
            "minor",
        )


def check_room(db: Account, names: set[str]) -> None:
    """Refuse a write that would take Mes produits past MAX_PRODUCTS."""
    # ponytail: read then write, two requests racing may pass 50 by a few; the rate
    # limit keeps it small. A trigger on user_products if it ever has to be exact.
    if len(set(db.owned_products()) | names) > MAX_PRODUCTS:
        raise CodedError(
            422,
            f"{MAX_PRODUCTS} produits au plus : retire-en de Mes produits pour en ajouter.",
            "too_many_products",
        )


class RoutineIn(BaseModel):
    days: dict[Day, DayRoutine]
    # A trial is evaluated apart, then adopted or abandoned.
    trial: bool = False

    @field_validator("days")
    @classmethod
    def _bounded(cls, days: dict[str, DayRoutine]) -> dict[str, DayRoutine]:
        # The routine text goes into every prompt, like the free text: same reason to cap.
        for routine in days.values():
            for moment in ("morning", "evening"):
                items = [i for i in routine.items(moment) if i.name.strip()]
                if len(items) > MAX_ITEMS or any(len(i.name) > MAX_NAME for i in items):
                    raise ValueError(
                        f"{MAX_ITEMS} produits par moment et {MAX_NAME} caractères par nom au plus."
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
            raise ValueError("Le nom du produit est vide.")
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


class ResumeIn(BaseModel):
    # Each product the paused job asks about, by the name typed: its full name, or None to
    # take it off the routine.
    products: dict[str, Annotated[str, Field(max_length=MAX_NAME)] | None]

    @field_validator("products")
    @classmethod
    def _named(cls, products: dict[str, str | None]) -> dict[str, str | None]:
        named = {old: new.strip() if new is not None else None for old, new in products.items()}
        if any(new is not None and new in ("", old) for old, new in named.items()):
            raise ValueError("Écris le nom complet de chaque produit, ou retire-le.")
        return named


class GuestIn(BaseModel):
    # The access token of the anonymous session that was open before signing in.
    guest_token: str = Field(min_length=1, max_length=4096)


class ChatIn(BaseModel):
    routine_version: int
    question: str = Field(min_length=1, max_length=MAX_TEXT)


# Response models: they put every shape the front reads into the OpenAPI schema, from
# which its TypeScript types are generated (`make types`).
class RoutineOut(BaseModel):
    version: int | None


class ChatOut(BaseModel):
    reply: str


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.get("/export")
def export(db: DB) -> Store:
    """The whole account in one document (GDPR portability); the screens read Supabase."""
    return db.export()


@app.put("/routine")
def save_routine(body: RoutineIn, db: DB) -> RoutineOut:
    """A new version, or `version: null` when the week is identical to the routine."""
    # All seven days, in order: a partial week would never compare equal to the routine.
    days = {day: body.days.get(day, DayRoutine()) for day in DAYS}
    # Every name of the week enters Mes produits, disabled ones too.
    check_room(db, names_in(days))
    # UTC, like the quotas' day. Deleted trials count: else create, delete, repeat.
    today = datetime.now(UTC).date()
    if sum(v.created_at.astimezone(UTC).date() == today for v in db.versions()) >= (
        MAX_VERSIONS_PER_DAY
    ):
        raise HTTPException(
            429, f"{MAX_VERSIONS_PER_DAY} versions de routine par jour au plus. Reviens demain."
        )
    return RoutineOut(version=db.save_routine(days, body.trial))


@app.post("/routine/{number}/adopt", status_code=204)
def adopt_version(number: int, db: DB) -> None:
    """Make a version the routine: a trial, or an older routine to go back to."""
    if not db.adopt_version(number):
        raise HTTPException(404, "Version introuvable.")


@app.delete("/routine/{number}", status_code=204)
def delete_trial(number: int, db: DB) -> None:
    """Abandon a trial: it stays in the database, out of every list. Numbers are kept."""
    version = db.version(number)
    if version is None:
        raise HTTPException(404, "Version introuvable.")
    if version.adopted_at is not None or not db.delete_trial(number):
        raise HTTPException(409, "Seul un essai se supprime : tes routines passées restent.")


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
        raise HTTPException(
            409, "Ce produit est encore dans ta routine ou un essai : retire-le d'abord de là."
        )
    db.disown_product(name)


@app.put("/context", status_code=204)
def save_context(body: ContextIn, db: DB) -> None:
    # Health data: never stored before the consent, which the front asks for in the form.
    has_any = body.concerns or body.symptoms.strip() or body.profile.strip()
    if has_any and not db.health_consent:
        raise CodedError(
            403, "Accepte d'abord le traitement de tes données de santé.", "consent_required"
        )
    db.write_context(body.symptoms, body.profile, list(dict.fromkeys(body.concerns)))


@app.post("/account/take-over", status_code=204)
def take_over(body: GuestIn, db: Member) -> None:
    """After signing in from an anonymous session: keep what it entered (Account.take_over)."""
    try:
        guest = supa.from_access_token(body.guest_token)
    except Exception:
        logger.info("Jeton de la session sans compte refusé.", exc_info=True)
        raise HTTPException(422, "Session sans compte expirée : rien à reprendre.") from None
    # Holding the token proves it is the caller's own session; a real account never merges.
    if not guest.anonymous:
        raise HTTPException(422, "Seule une session sans compte se reprend.")
    db.take_over(guest)


@app.post("/analyses", status_code=202)
def analyse(body: AnalysisIn, db: Member, llm: LLM, background: BackgroundTasks) -> AnalysisJob:
    """Start an analysis: the job is returned at once, its row tracks the run."""
    if supa.paused():
        raise HTTPException(503, "Les analyses sont momentanément suspendues. Réessaie plus tard.")
    refuse_minor(db.context()[1])
    version = db.routine()
    if body.routine_version is not None and body.routine_version != version.version:
        if body.kind == "symptoms":
            raise HTTPException(422, "Une analyse de tes symptômes porte sur ta routine actuelle.")
        version = db.version(body.routine_version)
        if version is None:
            raise HTTPException(404, "Version introuvable.")
    # Checked before the quota: the app charges a credit for an analysis of nothing.
    if not version.products():
        raise HTTPException(422, "Ajoute au moins un produit actif à ta routine.")
    baseline = db.review_baseline() if body.kind == "review" else None
    if body.kind == "review" and baseline is None:
        raise HTTPException(
            422,
            "Lance d'abord une analyse de tes symptômes : il faut savoir de quoi cette "
            "routine est censée te sortir.",
        )
    # The job before the quota: the database refuses a second running one, so a double
    # click or a second tab spends no credit.
    job = jobs.start(db, body.kind, version.version)
    if job is None:
        raise HTTPException(409, "Une analyse est déjà en cours.")
    # Booked before the model is called: the quota caps the bill, so the attempt spends it.
    try:
        book(db, "analyses")
    except Exception as refusal:
        # Closed at once, or the account stays blocked until the stale check frees it.
        try:
            db.fail_job(job.id, getattr(refusal, "detail", jobs.FAILED))
        except Exception:
            # The refusal is what the person needs to see; the stale check frees the job.
            logger.exception("Impossible de marquer l'analyse en échec.")
        raise
    _run_later(db, job, version, baseline, llm, background)
    return job


def _run_later(db, job, version, baseline, llm, background: BackgroundTasks) -> None:
    note, profile, concerns = db.context()
    symptoms = describe_symptoms(concerns, note)
    background.add_task(jobs.run, db, job.id, version, symptoms, profile, baseline, llm)


@app.post("/analyses/{job_id}/resume", status_code=202)
def resume(
    job_id: str, body: ResumeIn, db: Member, llm: LLM, background: BackgroundTasks
) -> AnalysisJob:
    """Resume a paused analysis once its unclear products are named or removed: no new
    credit, the one booked at the start covers it. It may pause again."""
    if supa.paused():
        raise HTTPException(503, "Les analyses sont momentanément suspendues. Réessaie plus tard.")
    job = db.job(job_id)
    if job is None:
        raise HTTPException(404, "Analyse introuvable.")
    if job.status != "paused":
        raise HTTPException(409, "Cette analyse n'est plus en pause.")
    refuse_minor(db.context()[1])  # the profile may have changed during the pause
    if set(body.products) != {p.name for p in job.pending_products}:
        raise HTTPException(422, "Précise chaque produit avant de reprendre l'analyse.")
    version = db.version(job.routine_version)
    if version is None:
        raise HTTPException(404, "Version introuvable.")
    removed = {old for old, new in body.products.items() if new is None}
    if set(version.products()) <= removed:
        raise HTTPException(422, "Ajoute au moins un produit actif à ta routine.")
    # Claimed first: of two resumes racing, only one edits the version and runs.
    job = db.resume_job(job_id)
    if job is None:
        raise HTTPException(409, "Cette analyse n'est plus en pause.")
    try:
        # On the same version, like the renames an analysis applies: a name typed wrong
        # is fixed, the routine itself does not change.
        for old, new in body.products.items():
            if new is None:
                db.remove_product(job.routine_version, old)
            else:
                db.rename_product(job.routine_version, old, new)
        version = db.version(job.routine_version)
    except Exception:
        db.fail_job(job_id, jobs.FAILED)
        raise
    baseline = db.review_baseline() if job.kind == "review" else None
    _run_later(db, job, version, baseline, llm, background)
    return job


@app.post("/analyses/{job_id}/abandon", status_code=204)
def abandon(job_id: str, db: DB) -> None:
    """Leave a paused analysis: its credit is not given back, the research was paid for."""
    db.abandon_jobs(job_id)


@app.post("/chat")
def ask(body: ChatIn, db: Member, llm: LLM) -> ChatOut:
    if supa.paused():
        raise HTTPException(503, "Le chat est momentanément suspendu.")
    version = db.version(body.routine_version)
    if version is None:
        raise HTTPException(404, "Version introuvable.")
    latest = db.latest_analysis(version.version)
    if latest is None:
        raise HTTPException(
            422, "Lance d'abord une analyse : la conversation s'appuie sur ses conclusions."
        )
    # The current profile only: correcting it must reopen the chat. An analysis cannot
    # store a minor profile, its start and resume refuse one.
    refuse_minor(db.context()[1])
    book(db, "chat_messages")
    try:
        reply = chat.answer(
            body.question,
            db.messages(version.version, limit=chat.HISTORY_WINDOW),
            chat.build_context(version, latest),
            llm=llm,
        )
    except Exception as error:
        # The provider's safety filters answer a 400 with one of these codes: asking
        # again fails the same way, so the person must rephrase, not retry.
        if getattr(error, "code", None) in REFUSAL_CODES:
            logger.warning("Question refusée par le fournisseur du modèle (%s).", error.code)
            raise HTTPException(
                422, "Cette question ne peut pas être traitée. Reformule-la."
            ) from None
        logger.exception("La réponse du chat a échoué.")
        raise HTTPException(502, "La réponse a échoué. Réessaie dans un instant.") from None
    db.add_messages(version.version, [("user", body.question), ("assistant", reply)])
    return ChatOut(reply=reply)
