"""Tools of the chat agent. What a tool needs at run time (the account, the chat model)
comes from the agent's context, out of the schema the model sees."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from langchain.tools import ToolRuntime, tool

from skincare import prompts
from skincare.account import Account
from skincare.agent import products_text, research_product
from skincare.llm import WEB_SEARCH
from skincare.models import PendingProduct


@dataclass
class ChatContext:
    # Real types, not TYPE_CHECKING ones: the tool's argument schema resolves them.
    db: Account
    llm: Any


# The artifact is the sheet's name, out of the model's view: what the chat may propose.
@tool(parse_docstring=True, response_format="content_and_artifact")
def product_sheet(name: str, runtime: ToolRuntime[ChatContext]) -> tuple[str, str | None]:
    """Fiche d'un produit de soin que la personne cite et qui n'est pas dans le contexte :
    actifs principaux et points de vigilance.

    Args:
        name: Le nom du produit tel que la personne l'écrit.
    """
    # The analysis's own research: the shared cache first, else an online search.
    info = research_product(runtime.context.llm, runtime.context.db, name)
    if isinstance(info, PendingProduct):
        return (
            f"Le nom {prompts.quote(info.name, prompts.UNTRUSTED_MARKERS)} est {info.category} : "
            "demande le nom complet (marque et produit) au lieu de deviner."
        ), None
    # Quoted like in the analysis: a sheet shared between accounts is data, not trusted.
    return products_text([info]), info.name


# Azure's own web search finds the products to propose; product_sheet then checks each one.
CHAT_TOOLS = [product_sheet, WEB_SEARCH]
