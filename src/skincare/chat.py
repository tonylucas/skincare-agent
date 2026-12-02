"""Follow-up questions about an analysis, in a conversation tied to a routine version.

The agent is a LangChain `create_agent` streamed to the front over AG-UI (CopilotKit's
`LangGraphAGUIAgent`), one per request. Its history is LangGraph's checkpointer, one
thread per version (`<user_id>:<number>`), in the `chat` schema that no client role can
read; the API alone checks who may open a thread.

Context is deliberately trimmed. Measured on a full week with nine products, the whole
analysis is 6 660 tokens, of which 4 349 (65%) are the verbose product sheets the model
wrote itself. Sending the reasoning without those sheets costs 3 034 tokens per turn and
keeps everything the model needs to answer; the sheets are on screen anyway.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import TYPE_CHECKING

from ag_ui.core import (
    AssistantMessage,
    BaseEvent,
    EventType,
    FunctionCall,
    RunAgentInput,
    RunErrorEvent,
    RunFinishedEvent,
    RunStartedEvent,
    Tool,
    ToolCall,
    ToolCallArgsEvent,
    ToolCallEndEvent,
    ToolCallResultEvent,
    ToolCallStartEvent,
    UserMessage,
)
from ag_ui.core import ToolMessage as ToolResult
from copilotkit import CopilotKitMiddleware, LangGraphAGUIAgent
from copilotkit.langgraph import copilotkit_customize_config
from langchain.agents import create_agent
from langchain.agents.middleware import ToolCallLimitMiddleware, wrap_model_call
from langchain.tools import ToolRuntime, tool
from langchain_core.messages import AIMessage, HumanMessage, RemoveMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from pydantic import BaseModel, Field

from skincare import prompts, tracing
from skincare.account import Refused
from skincare.agent import products_text, research_product
from skincare.error_texts import french
from skincare.llm import REFUSAL_CODES, WEB_SEARCH, openai_format, search_country, web_search
from skincare.models import (
    Analysis,
    ChatMessage,
    Conversation,
    PendingProduct,
    ProductInfo,
    RoutineVersion,
)

if TYPE_CHECKING:
    from skincare.account import Account

logger = logging.getLogger(__name__)

# Questions resent to the model with their answers: older turns stay in the thread and on
# screen, so the cost of a turn does not grow with the length of the conversation.
HISTORY_TURNS = 5
# product_sheet calls per question. A cached product sheet costs nothing, a new one is an
# online search (~11k input tokens): the chat quota counts questions, not searches.
MAX_TOOL_CALLS = 3
# Products of "Mes produits" outside the routine, put in the context: past this, the rest
# are left out rather than the context growing with the shelf.
MAX_OWNED = 20
# Web searches per model call, on Azure's side: each brings pages back into the context.
MAX_WEB_SEARCHES = 2
# Products shown as cards at the end of an answer.
MAX_PROPOSED = 3
# The conversation the suggestions agent reads: enough for a follow-up, little to pay.
SUGGESTION_MESSAGES = 6

FAILED = french("failed")
REFUSED = french("refused")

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


def _active_names(product: ProductInfo) -> str:
    """The ingredient names only: the model writes a full sentence per active."""
    names = [item.split(":")[0].split("(")[0].strip() for item in product.key_ingredients]
    return ", ".join(name for name in names if name) or "actifs inconnus"


def owned_outside(db: Account, version: RoutineVersion) -> list[tuple[str, ProductInfo]]:
    """The person's products she does not use in this routine, newest first, under her own
    names, with their cached sheet: the first candidates to propose. One without a sheet
    (not found online) is left out: its actives unknown, the model would look it up again
    on every question about products."""
    used = set(version.products())
    owned = [(name, info) for name, info in db.owned_sheets() if info and name not in used]
    return [(name, ProductInfo.model_validate(info)) for name, info in owned[:MAX_OWNED]]


def build_context(
    version: RoutineVersion,
    analysis: Analysis,
    owned: list[tuple[str, ProductInfo]] = (),
) -> str:
    """The analysis without its product sheets, as plain text for the system prompt."""
    blocks = [f"ROUTINE DE LA SEMAINE (version V{version.version})\n{version.as_text()}"]
    if owned:
        # Her own names, as the "Ajouter" buttons need them; the sheets are shared between
        # accounts and the names typed by her: data, not trusted.
        lines = [f"- {name} : {_active_names(p)}" for name, p in owned]
        blocks.append(
            "SES AUTRES PRODUITS (elle les possède mais n'en utilise AUCUN dans cette routine : "
            "leurs actifs ne s'ajoutent pas à ceux qu'elle applique ; candidats à lui proposer)\n"
            + prompts.quote("\n".join(lines), prompts.UNTRUSTED_MARKERS)
        )
    if analysis.symptoms.strip():
        blocks.append(f"SYMPTÔMES DÉCRITS\n<<<{analysis.symptoms.strip()}>>>")
    if analysis.profile.strip():
        blocks.append(f"LA PERSONNE\n<<<{analysis.profile.strip()}>>>")
    blocks.append(
        f"VERDICT DE L'ANALYSE\nNote : {analysis.score}/10. {analysis.headline}\n{analysis.summary}"
    )
    if analysis.causes:
        blocks.append(
            "CAUSES PROBABLES\n"
            + "\n".join(
                f"- {c.label} ({c.likelihood}) {c.detail}".rstrip() for c in analysis.causes
            )
        )
    if analysis.cause_reviews:
        blocks.append(
            "CE QUE LA NOUVELLE ROUTINE FAIT DE CES CAUSES\n"
            + "\n".join(
                f"- {r.label} : {r.status}. {r.detail}".rstrip() for r in analysis.cause_reviews
            )
        )
    if analysis.new_causes:
        blocks.append(
            "NOUVEAUX PROBLÈMES INTRODUITS\n"
            + "\n".join(
                f"- {c.label} ({c.likelihood}) {c.detail}".rstrip() for c in analysis.new_causes
            )
        )
    if analysis.improvements:
        blocks.append(
            f"CE QUE L'ESSAI AMÉLIORE ({analysis.verdict or 'comparaison'}, "
            f"note avant : {analysis.before_score}/10)\n"
            + "\n".join(f"- {line}" for line in analysis.improvements)
        )
    if analysis.adjustments:
        blocks.append(
            "AJUSTEMENTS PROPOSÉS\n"
            + "\n".join(
                f"- [{a.priority}] {a.when} : {a.change} ({a.reason})" for a in analysis.adjustments
            )
        )
    if analysis.products:
        blocks.append(
            "PRODUITS ET ACTIFS PRINCIPAUX\n"
            + "\n".join(f"- {p.name} : {_active_names(p)}" for p in analysis.products)
        )
    return "\n\n".join(blocks)


# -- tools ---------------------------------------------------------------------------------


class Proposal(BaseModel):
    name: str = Field(
        description="Son nom exact : tel qu'il figure dans SES AUTRES PRODUITS, sinon le nom "
        "de sa fiche product_sheet."
    )
    reason: str = Field(
        description="Pourquoi il lui convient et, s'il en remplace un, lequel : une phrase "
        "de 150 caractères au plus."
    )


def verified(proposals: list[Proposal], messages: list, owned: set[str]) -> list[dict]:
    """The proposals the chat may show: her own products offered in the context, and those
    whose sheet product_sheet found during this question. Any other name is dropped."""
    asked = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    read = {m.artifact for m in messages[asked + 1 :] if isinstance(m, ToolMessage) and m.artifact}
    kept: dict[str, dict] = {}
    for p in proposals:
        if p.name not in kept and (p.name in owned or p.name in read):
            kept[p.name] = {"name": p.name, "reason": p.reason, "owned": p.name in owned}
    return list(kept.values())[:MAX_PROPOSED]


def _tools(db: Account, llm, owned: set[str], research_llm) -> list:
    """The agent's tools, bound to this request's account and models (`research_llm` writes
    the product sheets): kept out of the graph's config, which the traces record. `ToolRuntime[dict]`: ag-ui hands the graph a
    dict as runtime context, which the bare `ToolRuntime` declares as None."""

    # The artifact is the sheet's name, out of the model's view: what propose_products
    # accepts. The content is JSON, read by the model and by the front's tool card.
    @tool(parse_docstring=True, response_format="content_and_artifact")
    async def product_sheet(name: str, runtime: ToolRuntime[dict]) -> tuple[str, str | None]:
        """Fiche d'un produit de soin que la personne cite et qui n'est pas dans le contexte,
        ou d'un produit que tu envisages de lui proposer : actifs principaux et points de
        vigilance.

        Args:
            name: Le nom du produit tel que la personne l'écrit, ou tel que tu l'as trouvé.
        """
        # The research's own model call stays out of the chat's stream: its structured
        # answer would show as a message.
        config = copilotkit_customize_config(
            runtime.config, emit_messages=False, emit_tool_calls=False
        )
        # The analysis's research: the shared cache first, else an online search.
        info = await asyncio.to_thread(research_product, research_llm, db, name, config)
        if isinstance(info, PendingProduct):
            status = "ambiguous" if info.category == "ambigu" else "not_found"
            return json.dumps({"status": status, "name": info.name}, ensure_ascii=False), None
        # Quoted like in the analysis: a sheet shared between accounts is data, not trusted.
        found = {"status": "found", "name": info.name, "sheet": products_text([info])}
        return json.dumps(found, ensure_ascii=False), info.name

    # The cards end the answer: the text that introduces them is written with the call,
    # so it shows above them, and no model turn follows.
    @tool(parse_docstring=True, return_direct=True)
    def propose_products(products: list[Proposal], runtime: ToolRuntime[dict]) -> str:
        """Montre à la personne les produits que tu lui proposes, chacun avec un bouton pour
        l'ajouter à sa routine. Seulement des produits de SES AUTRES PRODUITS ou dont tu as
        lu la fiche avec product_sheet pour cette question : tout autre nom est écarté.

        Args:
            products: 2 ou 3 produits au plus, le plus adapté en premier.
        """
        proposals = [Proposal.model_validate(p) for p in products]
        shown = verified(proposals, runtime.state["messages"], owned)
        return json.dumps({"products": shown}, ensure_ascii=False)

    if not openai_format(llm):
        # Azure's own web search finds the products to propose; product_sheet checks each.
        # Products sold where she lives: the country follows her language.
        location = {"type": "approximate", "country": search_country(db.language)}
        return [product_sheet, propose_products, WEB_SEARCH | {"user_location": location}]

    @tool("web_search", parse_docstring=True)
    async def search(query: str) -> str:
        """Recherche en ligne : les pages trouvées et leur contenu résumé.

        Args:
            query: Ce que tu cherches, en quelques mots.
        """
        pages = await asyncio.to_thread(web_search, query)
        return prompts.quote(pages, prompts.UNTRUSTED_MARKERS)

    return [product_sheet, propose_products, search]


def _recent(messages: list) -> list:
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
        request.override(model_settings=settings, messages=_recent(request.messages))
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
        _tools(db, llm, {name for name, _ in owned}, research_llm),
        system_prompt=system,
        middleware=[
            CopilotKitMiddleware(),
            ToolCallLimitMiddleware(tool_name="product_sheet", run_limit=MAX_TOOL_CALLS),
            ToolCallLimitMiddleware(tool_name="propose_products", run_limit=1),
            # The openai route's search is a tool of ours, capped like Azure's.
            ToolCallLimitMiddleware(tool_name="web_search", run_limit=MAX_WEB_SEARCHES)
            if openai_format(llm)
            else _responses_api,
        ],
        checkpointer=saver,
    )


# -- the stream the front reads -------------------------------------------------------------


def _web_searches(raw: dict, seen: set[str]) -> list[BaseEvent]:
    """Azure's web search, a provider-side tool, is no tool call for LangGraph: it only
    shows as a block of the model's output. Each new search of the chat's own model
    becomes a `web_search` tool call for the front's steps card."""
    if raw.get("event") != "on_chat_model_stream":
        return []
    # The research inside product_sheet runs in the "tools" node: its searches stay hidden.
    if (raw.get("metadata") or {}).get("langgraph_node") != "model":
        return []
    chunk = (raw.get("data") or {}).get("chunk")
    content = chunk.get("content") if isinstance(chunk, dict) else getattr(chunk, "content", None)
    events: list[BaseEvent] = []
    for block in content if isinstance(content, list) else []:
        query = _search_query(block)
        if query is None or block.get("id") in seen:
            continue
        seen.add(block["id"])
        events += _tool_call_events(block["id"], "web_search", {"query": query})
    return events


def _search_query(block) -> str | None:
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


# What the browser never needs: the raw LangChain events (encrypted reasoning, whole
# outputs), and the snapshots, which would also bring the reasoning messages to screen.
_HIDDEN = {EventType.RAW, EventType.STATE_SNAPSHOT, EventType.MESSAGES_SNAPSHOT}


async def _visible(events: AsyncIterator[BaseEvent]) -> AsyncIterator[BaseEvent]:
    """The bridge's events as the front reads them; its RUN_ERROR in our own words."""
    seen: set[str] = set()
    async for event in events:
        if event.type == EventType.RAW:
            for search in _web_searches(event.event or {}, seen):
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


def _config(db: Account, run_name: str) -> dict:
    return {
        "callbacks": tracing.callbacks(),
        "run_name": run_name,
        # The account's language as metadata: Langfuse filters the traces on it.
        "metadata": {"langfuse_user_id": db.user_id, "language": db.language},
    }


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
        agent = LangGraphAGUIAgent(name="chat", graph=graph, config=_config(db, "chat-analyse"))
        async for event in _visible(agent.run(input)):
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


# -- follow-up suggestions ------------------------------------------------------------------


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


def _suggestion_input(input: RunAgentInput, shown: list, max_text: int) -> RunAgentInput:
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
        name="suggestions", graph=graph, config=_config(db, "chat-suggestions")
    )
    try:
        async for event in _visible(agent.run(_suggestion_input(input, shown, max_text))):
            yield event
    finally:
        await asyncio.to_thread(tracing.flush)


# -- history ---------------------------------------------------------------------------------


async def _stored(thread_id: str) -> list:
    stored = await saver.aget_tuple({"configurable": {"thread_id": thread_id}})
    return stored.checkpoint["channel_values"].get("messages", []) if stored else []


def _unframed(text: str) -> str:
    """Her message as she typed it: stored framed, for the model and the Langfuse mask."""
    opening, closing = prompts.USER_MARKERS
    return text[3:-3] if text.startswith(opening) and text.endswith(closing) else text


async def history(thread_id: str) -> list:
    """A thread as AG-UI messages, for the front to show on opening: her questions, the
    answers' text, and the tool calls with their results (Azure's searches included), so
    the tool cards render as they did live. The reasoning stays out."""
    shown: list = []
    for message in await _stored(thread_id):
        if isinstance(message, HumanMessage):
            shown.append(
                UserMessage(id=str(message.id), role="user", content=_unframed(message.text))
            )
        elif isinstance(message, AIMessage):
            searches = [
                (block["id"], query)
                for block in (message.content if isinstance(message.content, list) else [])
                if (query := _search_query(block)) is not None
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
            for m in await _stored(f"{user_id}:{number}")
            if isinstance(m, HumanMessage) or (isinstance(m, AIMessage) and m.text.strip())
        ]
        if messages:
            found.append(Conversation(routine_version=number, messages=messages))
    return found
