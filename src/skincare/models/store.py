"""Everything persisted for one person."""

from __future__ import annotations

from pydantic import BaseModel, Field

from skincare.models.analysis import Analysis
from skincare.models.chat import ChatMessage, Conversation
from skincare.models.routine import DayRoutine, RoutineVersion


class Store(BaseModel):
    """Everything persisted, as a single JSON blob."""

    versions: list[RoutineVersion] = Field(default_factory=list)
    analyses: list[Analysis] = Field(default_factory=list)
    conversations: list[Conversation] = Field(default_factory=list)
    symptoms: str = ""
    profile: str = ""

    def current(self) -> RoutineVersion:
        """Latest version, or a throwaway V1 that is only persisted on the first save."""
        return self.versions[-1] if self.versions else RoutineVersion(version=1)

    def save_version(self, days: dict[str, DayRoutine]) -> RoutineVersion | None:
        """Append a new version unless the content is identical to the latest one."""
        if self.versions and self.versions[-1].days == days:
            return None
        version = RoutineVersion(version=len(self.versions) + 1, days=days)
        self.versions.append(version)
        return version

    def get_version(self, number: int) -> RoutineVersion | None:
        return next((v for v in self.versions if v.version == number), None)

    def last_symptom_analysis(self) -> Analysis | None:
        """The most recent analysis of a routine actually being lived with.

        A review judges a routine against this one: its symptoms and its causes are the
        problem to be solved. A review of a review would judge a plan against a plan.
        """
        found = [a for a in self.analyses if a.kind != "review" and a.products]
        return max(found, key=lambda a: a.created_at) if found else None

    def analyses_for(self, version: int) -> list[Analysis]:
        return [a for a in self.analyses if a.routine_version == version]

    def messages_for(self, version: int) -> list[ChatMessage]:
        """Read-only: never creates a conversation just by looking at one."""
        found = next((c for c in self.conversations if c.routine_version == version), None)
        return found.messages if found else []

    def add_message(self, version: int, role: str, content: str) -> ChatMessage:
        conversation = next((c for c in self.conversations if c.routine_version == version), None)
        if conversation is None:
            conversation = Conversation(routine_version=version)
            self.conversations.append(conversation)
        message = ChatMessage(role=role, content=content)
        conversation.messages.append(message)
        return message
