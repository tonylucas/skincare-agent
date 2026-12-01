"""Analyses run in the background, each one tracked by a row of `analysis_jobs`.

The life of an analysis, written once: `start` and `resume` check what the app refuses
(raising `Refused`), claim the job, book the credit and hand the run to `later`, which
runs it after the response; `run` is that run. The front then reads the row from
Supabase, so a refresh or a return later finds the run still going, or its outcome.
Messages meant for the person stay in French.
"""

import logging
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import openai
from langchain_openai.chat_models.base import OpenAIRefusalError

from skincare.account import Account, Refused
from skincare.agent import MAX_PRODUCTS, MedicalSign, OffTopic, ProductsUnclear, run_analysis
from skincare.llm import REFUSAL_CODES, Models, paused
from skincare.models import Analysis, AnalysisJob, RoutineVersion, describe_symptoms

logger = logging.getLogger(__name__)

FAILED = "L’analyse a échoué. Réessaie dans un instant."
INTERRUPTED = "L’analyse a été interrompue. Réessaie."
SATURATED = "Service saturé, réessaie dans une minute."
UNAVAILABLE = "Service indisponible. Réessaie dans un instant."
FILTERED = "Ta saisie a été refusée par le filtre de contenu. Reformule-la."
OFF_TOPIC = "Ce que tu as décrit ne parle pas de ta peau ni de ta routine."
# Well past the longest run: a first analysis researches up to 30 uncached products, a
# few at a time, each with a web search. A job older than this is an orphan, and its
# credit goes back: closing a live run would make its analysis free.
STALE_AFTER = timedelta(minutes=30)
SUSPENDED = "Les analyses sont momentanément suspendues. Réessaie plus tard."
EMPTY = "Ajoute au moins un produit actif à ta routine."
NO_SYMPTOMS = "Décris d’abord ce que tu observes : l’analyse part de tes symptômes."
TOO_MANY = f"L’analyse lit {MAX_PRODUCTS} produits au plus : désactive ou retire ceux en trop."
UNCHANGED = "Cette routine est celle de ton analyse de départ : change au moins un produit pour la comparer."
STALE = "Une analyse plus récente a été faite entre-temps."
NO_MORE_RENAMES = (
    "On a déjà cherché trois fois : retire les produits introuvables pour finir l’analyse."
)

# Runs a function after the response: FastAPI's `BackgroundTasks.add_task` in the API.
Later = Callable[..., None]


def start(
    db: Account,
    kind: str,
    routine_version: int | None,
    after: str | None,
    models: Models,
    later: Later,
) -> AnalysisJob:
    """Start an analysis of `routine_version`, the routine when None: the job is returned
    at once, its row tracks the run. `after` is the newest analysis the person has seen
    (None: none yet), so a tab left open does not redo one made elsewhere."""
    if paused():
        raise Refused(503, SUSPENDED)
    db.refuse_under_18()
    if after != db.latest_analysis_id():
        raise Refused(409, STALE, "stale_analysis")
    version = db.routine()
    if routine_version is not None and routine_version != version.version:
        if kind == "symptoms":
            raise Refused(422, "Une analyse de tes symptômes porte sur ta routine actuelle.")
        version = db.version(routine_version)
        if version is None:
            raise Refused(404, "Version introuvable.")
    baseline = _checked(db, kind, version)
    # The job before the quota: the database refuses a second running one, so a double
    # click or a second tab spends no credit.
    job = _claim(db, kind, version.version)
    if job is None:
        raise Refused(409, "Une analyse est déjà en cours.")
    # Booked before the model is called: the quota caps the bill, so the attempt spends it.
    try:
        db.book("analyses")
    except Exception as refusal:
        # Closed at once, or the account stays blocked until the stale check frees it. A
        # refusal booked nothing to give back; a booking whose answer was lost did.
        try:
            fail(db, job.id, getattr(refusal, "message", FAILED))
        except Exception:
            # The refusal is what the person needs to see; the stale check frees the job.
            logger.exception("Impossible de marquer l'analyse en échec.")
        raise
    _run_later(db, job, version, baseline, models, later)
    return job


def resume(
    db: Account, job_id: str, products: dict[str, str | None], models: Models, later: Later
) -> AnalysisJob:
    """Resume a paused analysis once its unclear products are named (a new name) or
    removed (None): no new credit, the one booked at the start covers it. It may pause
    again, so a new name, which costs a web search, is allowed `renames_left` times;
    a removal searches nothing and is always allowed."""
    if paused():
        raise Refused(503, SUSPENDED)
    job = db.job(job_id)
    if job is None:
        raise Refused(404, "Analyse introuvable.")
    if job.status != "paused":
        raise Refused(409, "Cette analyse n'est plus en pause.")
    db.refuse_under_18()
    if set(products) != {p.name for p in job.pending_products}:
        raise Refused(422, "Précise chaque produit avant de reprendre l'analyse.")
    renames_left = job.renames_left - any(new is not None for new in products.values())
    if renames_left < 0:
        raise Refused(422, NO_MORE_RENAMES, "no_more_renames")
    version = db.version(job.routine_version)
    if version is None:
        raise Refused(404, "Version introuvable.")
    # Checked on the week as the answers will leave it: a removal or a rename can bring a
    # trial back to the routine that was blamed.
    after = version.model_copy(deep=True)
    for old, new in products.items():
        if new is None:
            for day in after.days.values():
                day.morning = [item for item in day.morning if item.name != old]
                day.evening = [item for item in day.evening if item.name != old]
        else:
            after.rename(old, new)
    baseline = _checked(db, job.kind, after)
    # Claimed first: of two resumes racing, only one edits the version and runs.
    job = db.resume_job(job_id, renames_left)
    if job is None:
        raise Refused(409, "Cette analyse n'est plus en pause.")
    try:
        # On the same version, like the renames an analysis applies: a name typed wrong
        # is fixed, the routine itself does not change.
        for old, new in products.items():
            if new is None:
                db.remove_product(job.routine_version, old)
            else:
                db.rename_product(job.routine_version, old, new)
        version = db.version(job.routine_version)
    except Exception:
        fail(db, job_id, FAILED)
        raise
    _run_later(db, job, version, baseline, models, later)
    return job


def _checked(db: Account, kind: str, version: RoutineVersion) -> Analysis | None:
    """What a start and a resume both refuse, before any job or credit; the baseline a
    review is compared with. `version` is the week the run will read."""
    products = version.products()
    # Checked before the quota: the app charges a credit for an analysis of nothing.
    if not products:
        raise Refused(422, EMPTY)
    # Refused rather than cut: the agent would drop the rest without a word.
    if len(products) > MAX_PRODUCTS:
        raise Refused(422, TOO_MANY)
    if kind != "review":
        note, _, concerns = db.context()
        # Nothing observed: the model would fill the gap with symptoms of its own.
        if not describe_symptoms(concerns, note):
            raise Refused(422, NO_SYMPTOMS)
        return None
    baseline = db.review_baseline()
    if baseline is None:
        raise Refused(
            422,
            "Lance d'abord une analyse de tes symptômes : il faut savoir de quoi cette "
            "routine est censée te sortir.",
        )
    # A review of the very routine that was blamed would judge it as if it were new.
    blamed = db.version(baseline.routine_version)
    if version.version == baseline.routine_version or (blamed and blamed.days == version.days):
        raise Refused(422, UNCHANGED)
    return baseline


def _run_later(
    db: Account, job: AnalysisJob, version: RoutineVersion, baseline, models: Models, later: Later
) -> None:
    note, profile, concerns = db.context()
    symptoms = describe_symptoms(concerns, note)
    later(run, db, job.id, version, symptoms, profile, baseline, models)


def _claim(db: Account, kind: str, routine_version: int) -> AnalysisJob | None:
    """Insert the running job, or None when one is genuinely running already."""
    job = db.start_job(kind, routine_version)
    if job is None:
        # A new start abandons a paused one: its screen was left without a word (tab
        # closed, call lost), and leaving it is abandoning it.
        db.abandon_jobs()
        job = db.start_job(kind, routine_version)
    # ponytail: a task killed without a restart (never seen) leaves its row running;
    # the age check frees the account on the next attempt rather than never.
    if job is None and (stale := db.fail_stale_jobs(datetime.now(UTC) - STALE_AFTER, INTERRUPTED)):
        for stale_id in stale:
            _refund(db, stale_id)
        job = db.start_job(kind, routine_version)
    return job


def fail(
    db: Account, job_id: str, error: str, refund: bool = True, refusal: str | None = None
) -> None:
    """Close a running job as failed; a failure on our side gives its credit back."""
    db.fail_job(job_id, error, refusal)
    if refund:
        _refund(db, job_id)


def _refund(db: Account, job_id: str) -> None:
    # A credit not given back is the old behaviour, never a reason to fail the caller.
    try:
        db.refund(job_id)
    except Exception:
        logger.exception("Crédit de l'analyse non rendu.")


def _failure(error: Exception) -> tuple[str, bool]:
    """What a failed run tells the person, and whether its credit goes back: only a
    question the provider refuses is the person's doing (docs/GUARDRAILS.md, part 4)."""
    if getattr(error, "code", None) in REFUSAL_CODES:
        return FILTERED, False
    if isinstance(error, openai.RateLimitError):
        return SATURATED, True
    # A timeout is an APIConnectionError. A refusal of the model itself counts as an
    # outage until off-topic questions have their own refusal (TAC-176).
    if isinstance(
        error, (openai.APIConnectionError, openai.InternalServerError, OpenAIRefusalError)
    ):
        return UNAVAILABLE, True
    return FAILED, True


def _progress(db: Account, job_id: str, progress: dict) -> None:
    """Only what the waiting screen shows: a lost update must never cost the analysis."""
    try:
        db.progress_job(job_id, progress)
    except Exception:
        logger.warning("Progression de l'analyse non enregistrée.", exc_info=True)


def run(
    db: Account,
    job_id: str,
    current: RoutineVersion,
    symptoms: str,
    profile: str,
    baseline: Analysis | None,
    models: Models,
) -> None:
    """The analysis itself, after the response: saves it and closes the job either way."""
    saved = None
    try:
        # The secret key rather than the caller's JWT, which may expire during the run.
        db = db.detached()
        analysis = run_analysis(
            db,
            current,
            symptoms,
            profile,
            baseline=baseline,
            llm=models.analysis,
            research_llm=models.research,
            on_progress=lambda progress: _progress(db, job_id, progress),
        )
        # Inserts and targeted updates only: whatever was written during the run stays.
        saved = db.record_analysis(analysis)
        db.finish_job(job_id, saved)
    except MedicalSign as sign:
        # Not the person's fault, nor ours: no score, and the credit goes back (3 a day).
        try:
            fail(db, job_id, sign.sentence, refusal="medical_sign")
        except Exception:
            logger.exception("Impossible de clore l'analyse refusée.")
    except OffTopic:
        # The person's doing: the credit stays spent, or the model would be free to use.
        try:
            fail(db, job_id, OFF_TOPIC, refund=False, refusal="off_topic")
        except Exception:
            logger.exception("Impossible de clore l'analyse refusée.")
    except ProductsUnclear as unclear:
        try:
            db.pause_job(job_id, unclear.products)
        except Exception:
            logger.exception("Impossible de mettre l'analyse en pause.")
            fail(db, job_id, FAILED)
    except Exception as error:
        logger.exception("L'analyse a échoué.")
        try:
            # Once saved, the analysis exists: failing the job would make the person pay a
            # second credit for it. Finishing is retried once instead.
            if saved:
                db.finish_job(job_id, saved)
            else:
                fail(db, job_id, *_failure(error))
        except Exception:
            # Left running: the startup sweep or the stale check will close it.
            logger.exception("Impossible de marquer l'analyse en échec.")
