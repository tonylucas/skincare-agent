"""Analyses run in the background, each one tracked by a row of `analysis_jobs`.

The request only validates, books the quota and answers 202 with the job: the front then
reads the row from Supabase, so a refresh or a return later finds the run still going, or
its outcome. Messages meant for the person stay in French.
"""

import logging
from datetime import UTC, datetime, timedelta

from skincare.account import Account
from skincare.agent import ProductsUnclear, run_analysis
from skincare.models import Analysis, AnalysisJob, RoutineVersion

logger = logging.getLogger(__name__)

FAILED = "L’analyse a échoué. Réessaie dans un instant."
INTERRUPTED = "L’analyse a été interrompue. Réessaie."
# Well past the longest run (about a minute): a job older than this is an orphan.
STALE_AFTER = timedelta(minutes=10)


def start(db: Account, kind: str, routine_version: int) -> AnalysisJob | None:
    """Insert the running job, or None when one is genuinely running already."""
    job = db.start_job(kind, routine_version)
    if job is None:
        # A new start abandons a paused one: its screen was left without a word (tab
        # closed, call lost), and leaving it is abandoning it.
        db.abandon_jobs()
        job = db.start_job(kind, routine_version)
    # ponytail: a task killed without a restart (never seen) leaves its row running;
    # the age check frees the account on the next attempt rather than never.
    if job is None and db.fail_stale_jobs(datetime.now(UTC) - STALE_AFTER, INTERRUPTED):
        job = db.start_job(kind, routine_version)
    return job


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
    llm,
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
            llm=llm,
            on_progress=lambda progress: _progress(db, job_id, progress),
        )
        # Inserts and targeted updates only: whatever was written during the run stays.
        saved = db.record_analysis(analysis)
        db.finish_job(job_id, saved)
    except ProductsUnclear as unclear:
        try:
            db.pause_job(job_id, unclear.products)
        except Exception:
            logger.exception("Impossible de mettre l'analyse en pause.")
            db.fail_job(job_id, FAILED)
    except Exception:
        logger.exception("L'analyse a échoué.")
        try:
            # Once saved, the analysis exists: failing the job would make the person pay a
            # second credit for it. Finishing is retried once instead.
            if saved:
                db.finish_job(job_id, saved)
            else:
                db.fail_job(job_id, FAILED)
        except Exception:
            # Left running: the startup sweep or the stale check will close it.
            logger.exception("Impossible de marquer l'analyse en échec.")
