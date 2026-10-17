"""The whole account in one document: the export format (GET /export)."""

from __future__ import annotations

from datetime import date

from pydantic import BaseModel, Field

from skincare.models.analysis import Analysis
from skincare.models.chat import Conversation
from skincare.models.common import Concern
from skincare.models.routine import RoutineVersion


class Store(BaseModel):
    """Everything an account holds. Stored table by table (see `supa.py`), only
    assembled for the export."""

    versions: list[RoutineVersion] = Field(default_factory=list)
    analyses: list[Analysis] = Field(default_factory=list)
    conversations: list[Conversation] = Field(default_factory=list)
    concerns: list[Concern] = Field(default_factory=list)
    symptoms: str = ""
    profile: str = ""
    birth_date: date | None = None
