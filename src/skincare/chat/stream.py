"""The AG-UI event stream as the front reads it, and the Langfuse run config shared by
the chat and its follow-up suggestions."""

from __future__ import annotations

import json
import logging
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from ag_ui.core import (
    BaseEvent,
    EventType,
    RunErrorEvent,
    ToolCallArgsEvent,
    ToolCallEndEvent,
    ToolCallResultEvent,
    ToolCallStartEvent,
)

from skincare import tracing
from skincare.error_texts import french
from skincare.llm import REFUSAL_CODES

if TYPE_CHECKING:
    from skincare.account import Account

logger = logging.getLogger(__name__)

FAILED = french("failed")
REFUSED = french("refused")

# What the browser never needs: the raw LangChain events (encrypted reasoning, whole
# outputs), and the snapshots, which would also bring the reasoning messages to screen.
_HIDDEN = {EventType.RAW, EventType.STATE_SNAPSHOT, EventType.MESSAGES_SNAPSHOT}


def search_query(block) -> str | None:
    if not isinstance(block, dict) or block.get("type") != "web_search_call" or not block.get("id"):
        return None
    action = block.get("action") or {}
    return (action.get("query") or "") if action.get("type") == "search" else None


def _tool_call_events(call_id: str, name: str, args: dict) -> list[BaseEvent]:
    return [
        ToolCallStartEvent(
            type=EventType.TOOL_CALL_START, tool_call_id=call_id, tool_call_name=name
        ),
        ToolCallArgsEvent(
            type=EventType.TOOL_CALL_ARGS,
            tool_call_id=call_id,
            delta=json.dumps(args, ensure_ascii=False),
        ),
        ToolCallEndEvent(type=EventType.TOOL_CALL_END, tool_call_id=call_id),
        ToolCallResultEvent(
            type=EventType.TOOL_CALL_RESULT,
            message_id=f"{call_id}-result",
            tool_call_id=call_id,
            content="{}",
        ),
    ]


def web_searches(raw: dict, seen: set[str]) -> list[BaseEvent]:
    """Provider-side web search (Azure's `web_search_call` blocks, or Gemini's
    `grounding_metadata.web_search_queries`) is no tool call for LangGraph: each new
    search of the chat's own model becomes a `web_search` tool call for the front."""
    if raw.get("event") != "on_chat_model_stream":
        return []
    # The research inside product_sheet runs in the "tools" node: its searches stay hidden.
    if (raw.get("metadata") or {}).get("langgraph_node") != "model":
        return []
    chunk = (raw.get("data") or {}).get("chunk")
    content = chunk.get("content") if isinstance(chunk, dict) else getattr(chunk, "content", None)
    events: list[BaseEvent] = []
    for block in content if isinstance(content, list) else []:
        query = search_query(block)
        if query is None or block.get("id") in seen:
            continue
        seen.add(block["id"])
        events += _tool_call_events(block["id"], "web_search", {"query": query})
    # Gemini Google Search grounding queries arrive on response_metadata.
    meta = (
        chunk.get("response_metadata")
        if isinstance(chunk, dict)
        else getattr(chunk, "response_metadata", None)
    )
    grounding = (meta or {}).get("grounding_metadata") or {}
    for query in grounding.get("web_search_queries") or []:
        call_id = f"gemini-search-{query}"
        if not query or call_id in seen:
            continue
        seen.add(call_id)
        events += _tool_call_events(call_id, "web_search", {"query": query})
    return events


async def visible(events: AsyncIterator[BaseEvent]) -> AsyncIterator[BaseEvent]:
    """The bridge's events as the front reads them; its RUN_ERROR in our own words."""
    seen: set[str] = set()
    async for event in events:
        if event.type == EventType.RAW:
            for search in web_searches(event.event or {}, seen):
                yield search
        elif event.type == EventType.RUN_ERROR:
            # The bridge catches every exception and reports str(exc): never shown as is.
            if any(code in (event.message or "") for code in REFUSAL_CODES):
                logger.warning("Message refusé par le fournisseur du modèle.")
                yield RunErrorEvent(type=EventType.RUN_ERROR, message=REFUSED, code="refused")
            else:
                logger.error("La réponse du chat a échoué : %s", event.message)
                yield RunErrorEvent(type=EventType.RUN_ERROR, message=FAILED, code="failed")
        elif event.type not in _HIDDEN:
            yield event.model_copy(update={"raw_event": None})


def run_config(db: Account, run_name: str) -> dict:
    return {
        "callbacks": tracing.callbacks(),
        "run_name": run_name,
        # The account's language as metadata: Langfuse filters the traces on it.
        "metadata": {"langfuse_user_id": db.user_id, "language": db.language},
    }
