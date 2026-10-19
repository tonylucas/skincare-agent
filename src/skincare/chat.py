"""Follow-up questions about an analysis, in a conversation tied to a routine version.

Context is deliberately trimmed. Measured on a full week with nine products, the whole
analysis is 6 660 tokens, of which 4 349 (65%) are the verbose product sheets the model
wrote itself. Sending the reasoning without those sheets costs 3 034 tokens per turn and
keeps everything the model needs to answer; the sheets are on screen anyway.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from langchain.agents import create_agent
from langchain.agents.middleware import ToolCallLimitMiddleware, wrap_model_call
from langchain.agents.structured_output import ProviderStrategy
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import BaseModel, Field

from skincare import prompts, tracing
from skincare.llm import get_llm
from skincare.models import Analysis, ChatMessage, ProductInfo, RoutineVersion
from skincare.tools import CHAT_TOOLS, ChatContext

if TYPE_CHECKING:
    from skincare.account import Account

# Older turns stay on screen and in the database; only these are resent to the model, so
# the cost of a turn does not grow with the length of the conversation.
HISTORY_WINDOW = 10
# Tool calls per question. A cached product sheet costs nothing, a new one is an online
# search (~11k input tokens): the chat quota counts questions, not searches.
MAX_TOOL_CALLS = 3
# Products of "Mes produits" outside the routine, put in the context: past this, the rest
# are left out rather than the context growing with the shelf.
MAX_OWNED = 20
# Web searches per model call, on Azure's side: each brings pages back into the context.
MAX_WEB_SEARCHES = 2


class ChatReply(BaseModel):
    reply: str = Field(description="Ta réponse à la personne.")
    products: list[str] = Field(
        default_factory=list,
        description="Les produits que tu lui proposes d'ajouter à sa routine : pour un produit "
        "de SES AUTRES PRODUITS, son nom tel qu'il y figure ; sinon le nom exact de sa fiche "
        "product_sheet. Vide si tu n'en proposes aucun.",
    )


def _active_names(product: ProductInfo) -> str:
    """The ingredient names only: the model writes a full sentence per active."""
    names = [item.split(":")[0].split("(")[0].strip() for item in product.key_ingredients]
    return ", ".join(name for name in names if name) or "actifs inconnus"


def owned_outside(db: Account, version: RoutineVersion) -> list[tuple[str, ProductInfo | None]]:
    """The person's products she does not use in this routine, newest first, under her own
    names, with their cached sheet when there is one: the first candidates to propose."""
    used = set(version.products())
    owned = [(name, info) for name, info in db.owned_sheets() if name not in used]
    return [
        (name, ProductInfo.model_validate(info) if info else None)
        for name, info in owned[:MAX_OWNED]
    ]


def build_context(
    version: RoutineVersion,
    analysis: Analysis | None,
    owned: list[tuple[str, ProductInfo | None]] = (),
) -> str:
    """The analysis without its product sheets, as plain text for the system prompt."""
    blocks = [f"ROUTINE DE LA SEMAINE (version V{version.version})\n{version.as_text()}"]
    if owned:
        # Her own names, as the "Ajouter" buttons need them; the sheets are shared between
        # accounts and the names typed by her: data, not trusted.
        lines = [f"- {name} : {_active_names(p) if p else 'actifs inconnus'}" for name, p in owned]
        blocks.append(
            "SES AUTRES PRODUITS (elle les possède mais n'en utilise AUCUN dans cette routine : "
            "leurs actifs ne s'ajoutent pas à ceux qu'elle applique ; candidats à lui proposer)\n"
            + prompts.quote("\n".join(lines), prompts.UNTRUSTED_MARKERS)
        )
    if analysis is None:
        return "\n\n".join(blocks + ["Aucune analyse n'a encore été lancée sur cette version."])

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


@wrap_model_call
def _responses_api(request, handler):
    """`include` routes the call to the Responses API (Chat Completions refuses function
    tools with reasoning) and, with store=False, sends the reasoning back each round."""
    settings = request.model_settings | {
        "include": ["reasoning.encrypted_content"],
        "max_tool_calls": MAX_WEB_SEARCHES,
    }
    return handler(request.override(model_settings=settings))


def answer(
    question: str,
    history: list[ChatMessage],
    context: str,
    *,
    db: Account,
    owned: list[str] = (),
    llm=None,
) -> ChatReply:
    """Answer one follow-up question. `history` may hold the whole conversation.

    A LangChain agent: the model may call the tools of `tools.CHAT_TOOLS`, at most
    `MAX_TOOL_CALLS` times, then answers with what it has. It proposes only her `owned`
    products (those offered in the context) and products whose sheet it fetched in this
    turn: any other name is dropped, never shown as a button.
    """
    model = llm or get_llm()
    # ponytail: the system text comes from Langfuse but the prompt/trace link is skipped
    # here. Linking requires chaining a PromptTemplate, which does not fit a message list.
    system = prompts.template("skincare/analysis-chat").format(context=context)
    messages = []
    for message in history[-HISTORY_WINDOW:]:
        if message.role == "user":
            messages.append(HumanMessage(f"<<<{message.content}>>>"))
        else:
            messages.append(AIMessage(message.content))
    # Wrapped like every other free-text field: it is framed as data in the prompt,
    # and it is what the Langfuse mask keys on.
    messages.append(HumanMessage(f"<<<{question}>>>"))

    agent = create_agent(
        model,
        CHAT_TOOLS,
        system_prompt=system,
        context_schema=ChatContext,
        response_format=ProviderStrategy(ChatReply),
        middleware=[ToolCallLimitMiddleware(run_limit=MAX_TOOL_CALLS), _responses_api],
    )
    state = agent.invoke(
        {"messages": messages},
        config={"callbacks": tracing.callbacks(), "run_name": "chat-analyse"},
        context=ChatContext(db=db, llm=model),
    )
    tracing.flush()
    reply: ChatReply = state["structured_response"]
    found = {m.artifact for m in state["messages"] if isinstance(m, ToolMessage) and m.artifact}
    # Her own products need no check: they are already hers.
    found |= set(owned)
    return reply.model_copy(update={"products": [p for p in reply.products if p in found]})
