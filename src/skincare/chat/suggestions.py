"""Follow-up suggestions shown under the last chat answer, by a light agent of their own."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from typing import TYPE_CHECKING

from ag_ui.core import (
    AssistantMessage,
    BaseEvent,
    EventType,
    RunAgentInput,
    RunFinishedEvent,
    RunStartedEvent,
    Tool,
    UserMessage,
)
from copilotkit import CopilotKitMiddleware, LangGraphAGUIAgent
from langchain.agents import create_agent
from langchain.agents.middleware import wrap_model_call
from langgraph.checkpoint.memory import InMemorySaver

from skincare import prompts, tracing
from skincare.account import Refused
from skincare.chat.store import history
from skincare.chat.stream import run_config, visible
from skincare.llm import gemini_format, openai_format

if TYPE_CHECKING:
    from skincare.account import Account

# The conversation the suggestions agent reads: enough for a follow-up, little to pay.
SUGGESTION_MESSAGES = 6

# The suggestion engine's tool, defined here rather than taken from the browser: a fixed
# schema (two short messages) leaves nothing else for the model to write. The front reads
# its `suggestions` argument.
SUGGEST_TOOL = Tool(
    name="copilotkitSuggest",
    description="Montre en boutons les messages qu'elle pourrait t'envoyer ensuite.",
    parameters={
        "type": "object",
        "properties": {
            "suggestions": {
                "type": "array",
                "minItems": 2,
                "maxItems": 2,
                "items": {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string", "maxLength": 40},
                        "message": {"type": "string", "maxLength": 40},
                    },
                    "required": ["title", "message"],
                },
            }
        },
        "required": ["suggestions"],
    },
)
# The turn that asks for them, after the conversation; the rules are the Langfuse prompt's.
SUGGEST_REQUEST = "Propose les deux messages que je pourrais t'envoyer après ta dernière réponse."
# Two short strings and a little low-effort reasoning: anything longer is not a suggestion.
SUGGEST_MAX_TOKENS = 1024


@wrap_model_call
async def _force_suggest(request, handler):
    """The bridge ignores the front's tool choice: the suggestion tool is forced here,
    through the Responses API (function tools with reasoning need it), or Chat Completions
    on the openai route."""
    if openai_format(request.model):
        settings = request.model_settings | {"max_tokens": SUGGEST_MAX_TOKENS}
    elif gemini_format(request.model):
        settings = request.model_settings | {"max_output_tokens": SUGGEST_MAX_TOKENS}
    else:
        settings = request.model_settings | {
            "include": ["reasoning.encrypted_content"],
            "reasoning": {"effort": "low"},
            "max_output_tokens": SUGGEST_MAX_TOKENS,
        }
    return await handler(request.override(tool_choice="copilotkitSuggest", model_settings=settings))


def after_reply(input: RunAgentInput) -> bool:
    """Whether the browser asks right after an answer: its last message before the engine's
    instruction is not her question. A refused or failed run leaves her question last."""
    conversation = (input.messages or [])[:-1]
    return bool(conversation) and conversation[-1].role != "user"


def suggestion_input(input: RunAgentInput, shown: list, max_text: int) -> RunAgentInput:
    """The last exchanges of the stored thread as plain text, then the server's request.

    Nothing the browser sends reaches the model: not its messages (an invented answer),
    nor its tool or instruction, context or forwarded props. Her messages are framed like
    every other text she typed (the Langfuse mask too).
    """
    texts = [
        m
        for m in shown
        if m.role in ("user", "assistant") and isinstance(m.content, str) and m.content.strip()
    ][-SUGGESTION_MESSAGES:]
    messages = [
        UserMessage(id=m.id, role="user", content=prompts.quote(m.content[:max_text]))
        if m.role == "user"
        else AssistantMessage(id=m.id, role="assistant", content=m.content[:max_text])
        for m in texts
    ]
    messages.append(UserMessage(id=str(uuid.uuid4()), role="user", content=SUGGEST_REQUEST))
    return input.model_copy(
        update={
            "messages": messages,
            "tools": [SUGGEST_TOOL],
            "state": {},
            "context": [],
            "forwarded_props": {},
            "resume": None,
        }
    )


async def suggest(
    db: Account, llm, input: RunAgentInput, thread_id: str, max_text: int
) -> AsyncIterator[BaseEvent]:
    """Two follow-up questions for the last answer of `thread_id` (checked by the API), by
    a light agent of its own: no tools of ours, no stored thread, a quota of their own.
    The kill switch still applies (the API checks it). None unless the last message is an
    answer, and none past the quota: a bonus under the answer, not worth an error."""
    shown = await history(thread_id)
    nothing = not after_reply(input) or not shown or shown[-1].role == "user"
    if not nothing:
        try:
            # Booked only when the model will be called: the checks above cost nothing.
            await asyncio.to_thread(db.book, "chat_suggestions")
        except Refused:
            nothing = True
    if nothing:
        ids = {"thread_id": input.thread_id, "run_id": input.run_id}
        yield RunStartedEvent(type=EventType.RUN_STARTED, **ids)
        yield RunFinishedEvent(type=EventType.RUN_FINISHED, **ids)
        return
    # Langfuse's prompt fetch is synchronous: off the event loop.
    template = await asyncio.to_thread(
        prompts.template, "skincare/chat-suggestions", language=db.language
    )
    graph = create_agent(
        llm,
        [],
        system_prompt=template.format(),
        middleware=[CopilotKitMiddleware(), _force_suggest],
        # The bridge reads the state back: a fresh one per request keeps nothing.
        checkpointer=InMemorySaver(),
    )
    agent = LangGraphAGUIAgent(
        name="suggestions", graph=graph, config=run_config(db, "chat-suggestions")
    )
    try:
        async for event in visible(agent.run(suggestion_input(input, shown, max_text))):
            yield event
    finally:
        await asyncio.to_thread(tracing.flush)
