"""The chat, over AG-UI.

Called by the CopilotKit runtime (copilot/), which forwards the person's JWT; never by
the browser itself, hence out of the OpenAPI schema. A refusal is a RUN_ERROR event with
a code and its French text, not an HTTP error: through the runtime, an HTTP status only
reaches the front as an unreadable "HTTP 4xx" error.
"""

import asyncio
import logging
from typing import Annotated

from ag_ui.core import (
    EventType,
    MessagesSnapshotEvent,
    RunAgentInput,
    RunErrorEvent,
    RunFinishedEvent,
    RunStartedEvent,
    UserMessage,
)
from ag_ui.encoder import EventEncoder
from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from skincare import chat, prompts
from skincare.account import Account, Refused
from skincare.api.deps import AIModels, get_account, get_db
from skincare.api.errors import CodedError
from skincare.api.limits import MAX_TEXT
from skincare.llm import paused

logger = logging.getLogger(__name__)

router = APIRouter(include_in_schema=False)


def _refusal(input: RunAgentInput, error: HTTPException | Refused):
    message = error.message if isinstance(error, Refused) else error.detail
    code, params = getattr(error, "code", "failed"), getattr(error, "params", {})

    async def events():
        yield RunStartedEvent(
            type=EventType.RUN_STARTED, thread_id=input.thread_id, run_id=input.run_id
        )
        # `params`, an extra field AG-UI events accept, only when the text has blanks.
        extra = {"params": params} if params else {}
        yield RunErrorEvent(type=EventType.RUN_ERROR, message=message, code=code, **extra)

    return events()


def _stream(request: Request, input: RunAgentInput, events) -> StreamingResponse:
    """Server-sent events, the run in a task of its own: when the person stops it (the
    runtime closes the request), the task is cancelled, the model call with it. Closing
    the response alone would leave LangGraph running in the background. A failure ends the
    run with a RUN_ERROR, never a silent close."""
    encoder = EventEncoder(accept=request.headers.get("accept"))

    async def body():
        queue: asyncio.Queue = asyncio.Queue()

        async def produce():
            started = False
            try:
                async for event in events:
                    started = started or event.type == EventType.RUN_STARTED
                    await queue.put(event)
            except Exception:
                logger.exception("Le flux du chat a échoué.")
                if not started:
                    await queue.put(
                        RunStartedEvent(
                            type=EventType.RUN_STARTED,
                            thread_id=input.thread_id,
                            run_id=input.run_id,
                        )
                    )
                await queue.put(
                    RunErrorEvent(type=EventType.RUN_ERROR, message=chat.FAILED, code="failed")
                )
            finally:
                queue.put_nowait(None)

        task = asyncio.create_task(produce())
        try:
            while (event := await queue.get()) is not None:
                yield encoder.encode(event)
        finally:
            task.cancel()

    return StreamingResponse(body(), media_type=encoder.get_content_type())


def _chat_member(request: Request, authorization: str) -> Account:
    """The caller, as the routes' dependencies check it, plus a real account and an age."""
    db = get_account(get_db(request, authorization))
    if db.anonymous:
        raise CodedError(403, "signup_required")
    return db


def _question(input: RunAgentInput) -> UserMessage:
    """The last message only, her question: the thread's history is the server's, and
    anything else sent (an invented answer, a tool result) is not to be trusted."""
    last = input.messages[-1] if input.messages else None
    text = last.content if last is not None and last.role == "user" else None
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        raise CodedError(422, "invalid", max=MAX_TEXT)
    # Framed like every other text she types: data for the model, masked in Langfuse.
    return UserMessage(id=last.id, role="user", content=prompts.quote(text.strip()))


@router.post("/copilotkit/chat")
async def chat_run(
    input: RunAgentInput,
    request: Request,
    models: AIModels,
    authorization: Annotated[str, Header()] = "",
) -> StreamingResponse:
    def check():
        db = _chat_member(request, authorization)
        if paused():
            raise CodedError(503, "paused")
        version, latest = chat.thread(db, input.thread_id)
        # Adults only, by the declared birth date (docs/GUARDRAILS.md).
        db.refuse_under_18()
        question = _question(input)
        db.book("chat_messages")
        return db, version, latest, question

    try:
        db, version, latest, question = await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    # Her question only: no tools, state, context or props of the browser's. The bridge
    # would put the context in the system prompt and the props in the graph's input.
    run = input.model_copy(
        update={
            "messages": [question],
            "tools": [],
            "state": {},
            "context": [],
            "forwarded_props": {},
            "resume": None,
        }
    )
    return _stream(
        request, input, chat.answer(db, models.chat, version, latest, run, models.research)
    )


@router.post("/copilotkit/chat/history")
async def chat_history(
    input: RunAgentInput, request: Request, authorization: Annotated[str, Header()] = ""
) -> StreamingResponse:
    """A thread's messages, read when the chat opens (the runtime's `connect`): free, so
    neither the quota nor the kill switch applies."""

    def check():
        db = _chat_member(request, authorization)
        chat.thread(db, input.thread_id)
        db.refuse_under_18()

    try:
        await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    messages = await chat.history(input.thread_id)

    async def events():
        ids = {"thread_id": input.thread_id, "run_id": input.run_id}
        yield RunStartedEvent(type=EventType.RUN_STARTED, **ids)
        yield MessagesSnapshotEvent(type=EventType.MESSAGES_SNAPSHOT, messages=messages)
        yield RunFinishedEvent(type=EventType.RUN_FINISHED, **ids)

    return _stream(request, input, events())


class ThreadIn(BaseModel):
    thread_id: str = Field(alias="threadId", max_length=200)


@router.post("/copilotkit/thread", status_code=204)
def chat_thread_owner(
    body: ThreadIn, request: Request, authorization: Annotated[str, Header()] = ""
) -> None:
    """204 when the thread is the caller's. The runtime asks before it lets a run, a
    reconnection or a stop through: its runner finds a run by thread id alone, so a stop
    would otherwise reach another person's answer without the API ever seeing it."""
    chat.own(_chat_member(request, authorization), body.thread_id)


@router.post("/copilotkit/suggestions")
async def chat_suggestions(
    input: RunAgentInput,
    request: Request,
    models: AIModels,
    authorization: Annotated[str, Header()] = "",
) -> StreamingResponse:
    """The follow-up questions under the last answer: their own quota (one short call
    per answer), on a throwaway thread, but never while the chat is paused. They read the
    conversation's own thread (the front's `chatThread` property), checked like the chat's."""

    def check():
        db = _chat_member(request, authorization)
        db.refuse_under_18()
        if paused():
            raise CodedError(503, "paused")
        props = input.forwarded_props if isinstance(input.forwarded_props, dict) else {}
        thread_id = props.get("chatThread")
        thread_id = thread_id if isinstance(thread_id, str) else ""
        chat.thread(db, thread_id)
        return db, thread_id

    try:
        db, thread_id = await run_in_threadpool(check)
    except (HTTPException, Refused) as error:
        return _stream(request, input, _refusal(input, error))
    return _stream(request, input, chat.suggest(db, models.chat, input, thread_id, MAX_TEXT))
