"""Follow-up questions about an analysis, in a conversation tied to a routine version.

Context is deliberately trimmed. Measured on a full week with nine products, the whole
analysis is 6 660 tokens, of which 4 349 (65%) are the verbose product sheets the model
wrote itself. Sending the reasoning without those sheets costs 3 034 tokens per turn and
keeps everything the model needs to answer; the sheets are on screen anyway.
"""

from __future__ import annotations

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

from skincare import prompts, tracing
from skincare.llm import get_llm
from skincare.models import Analysis, ChatMessage, ProductInfo, RoutineVersion

# Older turns stay on screen and in the database; only these are resent to the model, so
# the cost of a turn does not grow with the length of the conversation.
HISTORY_WINDOW = 10


def _active_names(product: ProductInfo) -> str:
    """The ingredient names only: the model writes a full sentence per active."""
    names = [item.split(":")[0].split("(")[0].strip() for item in product.key_ingredients]
    return ", ".join(name for name in names if name) or "actifs inconnus"


def build_context(version: RoutineVersion, analysis: Analysis | None) -> str:
    """The analysis without its product sheets, as plain text for the system prompt."""
    blocks = [f"ROUTINE DE LA SEMAINE (version V{version.version})\n{version.as_text()}"]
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


def answer(question: str, history: list[ChatMessage], context: str, *, llm=None) -> str:
    """Answer one follow-up question. `history` may hold the whole conversation."""
    model = llm or get_llm()
    # ponytail: the system text comes from Langfuse but the prompt/trace link is skipped
    # here. Linking requires chaining a PromptTemplate, which does not fit a message list.
    system = prompts.template("skincare/analysis-chat").format(context=context)
    messages = [SystemMessage(system)]
    for message in history[-HISTORY_WINDOW:]:
        if message.role == "user":
            messages.append(HumanMessage(f"<<<{message.content}>>>"))
        else:
            messages.append(AIMessage(message.content))
    # Wrapped like every other free-text field: it is framed as data in the prompt,
    # and it is what the Langfuse mask keys on.
    messages.append(HumanMessage(f"<<<{question}>>>"))

    reply = model.invoke(
        messages,
        config={
            "callbacks": tracing.callbacks(),
            "run_name": "chat-analyse",
        },
    )
    tracing.flush()
    # The Responses API answers a list of content blocks: `.text` joins the text ones.
    return reply.text if hasattr(reply, "text") else str(reply)
