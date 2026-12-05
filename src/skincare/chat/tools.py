"""Tools the chat agent may call: `product_sheet`, `propose_products`, and web search."""

from __future__ import annotations

import asyncio
import json
from typing import TYPE_CHECKING

from copilotkit.langgraph import copilotkit_customize_config
from langchain.tools import ToolRuntime, tool
from langchain_core.messages import HumanMessage, ToolMessage
from pydantic import BaseModel, Field

from skincare import prompts
from skincare.agent import products_text, research_product
from skincare.llm import (
    GOOGLE_SEARCH,
    WEB_SEARCH,
    gemini_format,
    openai_format,
    search_country,
    web_search,
)
from skincare.models import PendingProduct

if TYPE_CHECKING:
    from skincare.account import Account

# product_sheet calls per question. A cached product sheet costs nothing, a new one is an
# online search (~11k input tokens): the chat quota counts questions, not searches.
MAX_TOOL_CALLS = 3
# Web searches per model call, on Azure's side: each brings pages back into the context.
MAX_WEB_SEARCHES = 2
# Products shown as cards at the end of an answer.
MAX_PROPOSED = 3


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


def agent_tools(db: Account, llm, owned: set[str], research_llm) -> list:
    """The agent's tools, bound to this request's account and models (`research_llm` writes
    the product sheets): kept out of the graph's config, which the traces record.
    `ToolRuntime[dict]`: ag-ui hands the graph a dict as runtime context, which the bare
    `ToolRuntime` declares as None."""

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

    if gemini_format(llm):
        # Gemini's native Google Search grounding finds products; product_sheet checks each.
        return [product_sheet, propose_products, GOOGLE_SEARCH]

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
