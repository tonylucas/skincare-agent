"""A background analysis, tracked by a row of `analysis_jobs`."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class AnalysisJob(BaseModel):
    # No defaults: every field is required in the schema, as in a row of the table.
    id: str
    kind: Literal["symptoms", "review"]
    status: Literal["running", "done", "failed"]
    routine_version: int
    error: str | None
    analysis_id: str | None
    created_at: datetime
    finished_at: datetime | None
    # Live progress, written as the graph runs: see agent.STAGES.
    stage: int
    products_done: int
    products_total: int
