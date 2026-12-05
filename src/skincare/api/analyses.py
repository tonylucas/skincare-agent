"""Analyses as jobs: the routes start, resume or abandon one; `jobs` owns their life."""

from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks
from pydantic import BaseModel, Field, field_validator

from skincare import jobs
from skincare.api.deps import DB, AIModels, Member
from skincare.api.errors import validation_error
from skincare.api.limits import MAX_NAME
from skincare.models import AnalysisJob

router = APIRouter()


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


@router.post("/analyses", status_code=202)
def analyse(
    body: AnalysisIn, db: Member, models: AIModels, background: BackgroundTasks
) -> AnalysisJob:
    """Start an analysis: the job is returned at once, its row tracks the run."""
    return jobs.start(db, body.kind, body.routine_version, body.after, models, background.add_task)


@router.post("/analyses/{job_id}/resume", status_code=202)
def resume(
    job_id: str, body: ResumeIn, db: Member, models: AIModels, background: BackgroundTasks
) -> AnalysisJob:
    """Resume a paused analysis once its unclear products are named or removed: no new
    credit, the one booked at the start covers it. It may pause again."""
    return jobs.resume(db, job_id, body.products, models, background.add_task)


@router.post("/analyses/{job_id}/abandon", status_code=204)
def abandon(job_id: str, db: DB) -> None:
    """Leave a paused analysis: its credit is not given back, the research was paid for."""
    db.abandon_jobs(job_id)
