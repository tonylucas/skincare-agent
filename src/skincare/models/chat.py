"""Questions asked about a routine version."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field

from skincare.models.common import utc_now


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str
    # Products the assistant proposed, by their sheet's name: one "Ajouter" button each.
    products: list[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utc_now)


class Conversation(BaseModel):
    """Questions asked about one routine version, kept across sessions."""

    routine_version: int
    messages: list[ChatMessage] = Field(default_factory=list)
