"""The chat's conversations, as the account's export shows them. They are stored by the
chat's checkpointer (see `chat/store.py`), not as models."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: str  # "user" | "assistant"
    content: str


class Conversation(BaseModel):
    """Questions asked about one routine version, and the answers' text."""

    routine_version: int
    messages: list[ChatMessage] = Field(default_factory=list)
