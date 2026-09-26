"""Analyses run in the background, each one tracked by a row of `analysis_jobs`.

The request only validates, books the quota and answers 202 with the job: the front then
reads the row from Supabase, so a refresh or a return later finds the run still going, or
its outcome. Messages meant for the person stay in French.
"""

import logging
from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel

from skincare.agent import run_analysis
from skincare.models import Analysis, RoutineVersion
from skincare.storage import load_store, save_store
from skincare.supa import Database

logger = logging.getLogger(__name__)

FAILED = "L’analyse a échoué. Réessaie dans un instant."
INTERRUPTED = "L’analyse a été interrompue. Réessaie."
# Well past the longest run (about a minute): a job older than this is an orphan.
STALE_AFTER = timedelta(minutes=10)


class AnalysisJob(BaseModel):
    # No defaults: every field is required in the schema, as in a row of the table.
    id: str
    kind: Literal["symptoms", "review"]
    status: Literal["running", "done", "failed"]
    routine_version: int
    error: str | None
    analysis_created_at: datetime | None
    created_at: datetime
    finished_at: datetime | None


def start(db: Database, kind: str, routine_version: int) -> AnalysisJob | None:
    """Insert the running job, or None when one is genuinely running already."""
    row = db.start_job(kind, routine_version)
    # ponytail: a task killed without a restart (never seen) leaves its row running;
    # the age check frees the account on the next attempt rather than never.
    if row is None and db.fail_stale_jobs(datetime.now(UTC) - STALE_AFTER, INTERRUPTED):
        row = db.start_job(kind, routine_version)
    return AnalysisJob.model_validate(row) if row else None


def run(
    db: Database,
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
        analysis = run_analysis(db, current, symptoms, profile, baseline=baseline, llm=llm)
        # The run takes up to a minute: saving the store read before it would erase
        # whatever was written meanwhile. So reload, and replay the product renames onto
        # the same version.
        # ponytail: last write wins in the few ms between reload and save; a
        # compare-and-swap on a revision column if two devices ever collide there.
        fresh = load_store(db)
        target = fresh.get_version(current.version)
        for product in analysis.products:
            if product.entered_name and target is not None:
                target.rename(product.entered_name, product.name)
        fresh.analyses.append(analysis)
        save_store(db, fresh)
        saved = analysis.created_at
        db.finish_job(job_id, saved)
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
