"""A background analysis, tracked by a row of `analysis_jobs`."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class PendingProduct(BaseModel):
    """A product the research could not pin down: the paused job asks for its full name."""

    name: str
    category: Literal["ambigu", "introuvable"]


class AnalysisJob(BaseModel):
    # No defaults: every field is required in the schema, as in a row of the table.
    id: str
    kind: Literal["symptoms", "review"]
    # paused: waits for the products to be named precisely; abandoned: left while paused.
    status: Literal["running", "paused", "done", "failed", "abandoned"]
    routine_version: int
    error: str | None
    # A refusal rather than an outage, `error` holding what the person reads: see jobs.run.
    refusal: Literal["medical_sign", "off_topic"] | None
    # Set when the credit went back (3 a day at most): the refusal screen says so.
    refunded_at: datetime | None
    analysis_id: str | None
    created_at: datetime
    # The last start or resume: a run is stale counted from it, not from the creation.
    started_at: datetime
    finished_at: datetime | None
    # Live progress, written as the graph runs: see agent.STAGES.
    stage: int
    products_done: int
    products_total: int
    pending_products: list[PendingProduct]
    # Resumes with a new name still allowed, each one a web search: at 0, removal only.
    renames_left: int
