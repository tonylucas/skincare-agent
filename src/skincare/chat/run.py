"""Running a chat turn on a routine version's thread, with rollback on failure or stop."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from ag_ui.core import BaseEvent, EventType, RunAgentInput
from copilotkit import CopilotKitMiddleware, LangGraphAGUIAgent
from langchain.agents import create_agent
from langchain.agents.middleware import ToolCallLimitMiddleware, wrap_model_call
from langchain_core.messages import HumanMessage, RemoveMessage
from langchain_core.utils.function_calling import convert_to_openai_tool

from skincare import prompts, tracing
from skincare.chat import store
from skincare.chat.context import build_context, owned_outside
from skincare.chat.stream import run_config, visible
from skincare.chat.tools import MAX_TOOL_CALLS, MAX_WEB_SEARCHES, agent_tools
from skincare.llm import gemini_format, openai_format
from skincare.models import Analysis, RoutineVersion

if TYPE_CHECKING:
    from skincare.account import Account

logger = logging.getLogger(__name__)

# Questions resent to the model with their answers: older turns stay in the thread and on
# screen, so the cost of a turn does not grow with the length of the conversation.
HISTORY_TURNS = 5


def recent(messages: list) -> list:
    """From the HISTORY_TURNS-th last question on: a turn is never cut in half."""
    questions = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    return messages[questions[-HISTORY_TURNS] :] if len(questions) > HISTORY_TURNS else messages


@wrap_model_call
async def _responses_api(request, handler):
    """`include` routes the call to the Responses API (Chat Completions refuses function
    tools with reasoning) and, with store=False, sends the reasoning back each round."""
    settings = request.model_settings | {
        "include": ["reasoning.encrypted_content"],
        "max_tool_calls": MAX_WEB_SEARCHES,
    }
    return await handler(
        request.override(model_settings=settings, messages=recent(request.messages))
    )


@wrap_model_call
async def _gemini_request(request, handler):
    """Keep only the last HISTORY_TURNS turns, enable built-in Google Search alongside
    function tools (`include_server_side_tool_invocations`), and pre-convert BaseTools to
    dicts before bind_tools so `ToolRuntime` is stripped cleanly."""
    tools = [t if isinstance(t, dict) else convert_to_openai_tool(t) for t in request.tools]
    settings = request.model_settings | {
        "tool_config": {"include_server_side_tool_invocations": True}
    }
    return await handler(
        request.override(messages=recent(request.messages), tools=tools, model_settings=settings)
    )


def _graph(db: Account, llm, version: RoutineVersion, analysis: Analysis, research_llm):
    owned = owned_outside(db, version)
    # ponytail: the system text comes from Langfuse but the prompt/trace link is skipped
    # here. Linking requires chaining a PromptTemplate, which does not fit a message list.
    system = prompts.template("skincare/analysis-chat", language=db.language).format(
        context=build_context(version, analysis, owned)
    )
    return create_agent(
        llm,
        agent_tools(db, llm, {name for name, _ in owned}, research_llm),
        system_prompt=system,
        middleware=[
            CopilotKitMiddleware(),
            ToolCallLimitMiddleware(tool_name="product_sheet", run_limit=MAX_TOOL_CALLS),
            ToolCallLimitMiddleware(tool_name="propose_products", run_limit=1),
            # The openai route's search is a tool of ours, capped like Azure's.
            ToolCallLimitMiddleware(tool_name="web_search", run_limit=MAX_WEB_SEARCHES)
            if openai_format(llm)
            else (_gemini_request if gemini_format(llm) else _responses_api),
        ],
        checkpointer=store.saver,
    )


async def answer(
    db: Account,
    llm,
    version: RoutineVersion,
    analysis: Analysis,
    input: RunAgentInput,
    research_llm=None,
) -> AsyncIterator[BaseEvent]:
    """One question (the last message of `input`, already booked on the quota), answered
    on the version's thread by `llm`; `research_llm` (else `llm`) writes the product sheets.

    A run that does not finish (a failure, a provider's refusal, a stop) keeps nothing:
    what it added to the thread is removed, and the message is given back.
    """
    thread_config = {"configurable": {"thread_id": input.thread_id}}
    graph, before, finished = None, None, False
    try:
        # Inside the try, so that a failure here also gives the message back. In a thread:
        # its Supabase and Langfuse calls are synchronous and would block every stream.
        graph = await asyncio.to_thread(_graph, db, llm, version, analysis, research_llm or llm)
        state = await graph.aget_state(thread_config)
        before = {m.id for m in state.values.get("messages", [])}
        agent = LangGraphAGUIAgent(name="chat", graph=graph, config=run_config(db, "chat-analyse"))
        async for event in visible(agent.run(input)):
            yield event
            if event.type == EventType.RUN_ERROR:
                return
        finished = True
    finally:
        if not finished:
            await _undo(db, graph, thread_config, before)
        await asyncio.to_thread(tracing.flush)


async def _undo(db: Account, graph, thread_config: dict, before: set[str] | None) -> None:
    """Remove what the run added to the thread (when its state was read before it), then
    give the message back."""
    try:
        if graph is not None and before is not None:
            state = await graph.aget_state(thread_config)
            added = [m for m in state.values.get("messages", []) if m.id not in before]
            if added:
                await graph.aupdate_state(
                    thread_config, {"messages": [RemoveMessage(id=m.id) for m in added]}
                )
    except Exception:
        logger.exception("Fil du chat non rétabli après une réponse interrompue.")
    try:
        await asyncio.to_thread(db.refund_message)
    except Exception:
        logger.exception("Message du chat non rendu.")
