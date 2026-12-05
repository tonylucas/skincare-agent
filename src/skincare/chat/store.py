"""Chat history in LangGraph's checkpointer (`chat` schema), thread ownership, and replay."""

from __future__ import annotations

import json
import logging
import os
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

from ag_ui.core import AssistantMessage, FunctionCall, ToolCall, UserMessage
from ag_ui.core import ToolMessage as ToolResult
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver

from skincare import prompts
from skincare.account import Refused
from skincare.chat.stream import search_query
from skincare.models import Analysis, ChatMessage, Conversation, RoutineVersion

if TYPE_CHECKING:
    from skincare.account import Account

logger = logging.getLogger(__name__)

# The checkpointer, opened by `history_store()` at the API's startup.
saver = InMemorySaver()


@asynccontextmanager
async def history_store():
    """Open the chat's checkpointer for the API's lifetime: Postgres when SUPABASE_DB_URL
    is set (its tables in the `chat` schema), else in memory, lost at each restart."""
    global saver
    url = os.getenv("SUPABASE_DB_URL")
    if not url:
        logger.error("SUPABASE_DB_URL absente : l'historique du chat reste en mémoire.")
        yield
        return
    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
    from psycopg.rows import dict_row
    from psycopg_pool import AsyncConnectionPool

    async def in_chat_schema(connection) -> None:
        # Per connection rather than in the URL: a pooler may drop the `options` parameter.
        await connection.execute("set search_path to chat")

    # Autocommit: setup() creates its indexes CONCURRENTLY. No prepared statements: they do
    # not survive a pooler.
    # ponytail: 4 connections for one machine; raise with the pooler's limit if chats queue.
    async with AsyncConnectionPool(
        url,
        min_size=1,
        max_size=4,
        open=False,
        configure=in_chat_schema,
        kwargs={"autocommit": True, "prepare_threshold": None, "row_factory": dict_row},
    ) as pool:
        saver = AsyncPostgresSaver(pool)
        await saver.setup()
        yield


def own(db: Account, thread_id: str) -> int:
    """The version number of a thread (`<user_id>:<number>`) of the caller's.

    The front picks the thread id, so it is checked against the caller's account here:
    the checkpointer and the runtime's runner have no row-level security of their own.
    """
    owner, _, number = thread_id.rpartition(":")
    if owner != db.user_id or not number.isdigit():
        raise Refused(403, "forbidden")
    return int(number)


def thread(db: Account, thread_id: str) -> tuple[RoutineVersion, Analysis]:
    """The version a thread of the caller's talks about, and its latest analysis."""
    version = db.version(own(db, thread_id))
    if version is None:
        raise Refused(404, "not_found")
    latest = db.latest_analysis(version.version)
    if latest is None:
        raise Refused(422, "analysis_required")
    return version, latest


async def stored(thread_id: str) -> list:
    entry = await saver.aget_tuple({"configurable": {"thread_id": thread_id}})
    return entry.checkpoint["channel_values"].get("messages", []) if entry else []


def _unframed(text: str) -> str:
    """Her message as she typed it: stored framed, for the model and the Langfuse mask."""
    opening, closing = prompts.USER_MARKERS
    return text[3:-3] if text.startswith(opening) and text.endswith(closing) else text


async def history(thread_id: str) -> list:
    """A thread as AG-UI messages, for the front to show on opening: her questions, the
    answers' text, and the tool calls with their results (Azure's searches included), so
    the tool cards render as they did live. The reasoning stays out."""
    shown: list = []
    for message in await stored(thread_id):
        if isinstance(message, HumanMessage):
            shown.append(
                UserMessage(id=str(message.id), role="user", content=_unframed(message.text))
            )
        elif isinstance(message, AIMessage):
            searches = [
                (block["id"], query)
                for block in (message.content if isinstance(message.content, list) else [])
                if (query := search_query(block)) is not None
            ]
            calls = [
                ToolCall(
                    id=call_id,
                    type="function",
                    function=FunctionCall(
                        name="web_search",
                        arguments=json.dumps({"query": query}, ensure_ascii=False),
                    ),
                )
                for call_id, query in searches
            ] + [
                ToolCall(
                    id=str(call["id"]),
                    type="function",
                    function=FunctionCall(
                        name=call["name"], arguments=json.dumps(call["args"], ensure_ascii=False)
                    ),
                )
                for call in message.tool_calls
            ]
            if not calls and not message.text.strip():
                continue  # reasoning only
            shown.append(
                AssistantMessage(
                    id=str(message.id),
                    role="assistant",
                    content=message.text,
                    tool_calls=calls or None,
                )
            )
            shown += [
                ToolResult(id=f"{call_id}-result", role="tool", content="{}", tool_call_id=call_id)
                for call_id, _ in searches
            ]
        elif isinstance(message, ToolMessage):
            shown.append(
                ToolResult(
                    id=str(message.id),
                    role="tool",
                    content=message.text,
                    tool_call_id=message.tool_call_id,
                )
            )
    return shown


async def conversations(user_id: str, versions: list[int]) -> list[Conversation]:
    """Her questions and the answers' text, per version, for the account's export."""
    found = []
    for number in versions:
        # ponytail: one read per version; a listing by thread prefix if accounts get
        # hundreds of versions.
        messages = [
            ChatMessage(role="user", content=_unframed(m.text))
            if isinstance(m, HumanMessage)
            else ChatMessage(role="assistant", content=m.text)
            for m in await stored(f"{user_id}:{number}")
            if isinstance(m, HumanMessage) or (isinstance(m, AIMessage) and m.text.strip())
        ]
        if messages:
            found.append(Conversation(routine_version=number, messages=messages))
    return found
