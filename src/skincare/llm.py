"""Chat model factory, and the kill switch that stops calling it. Everything comes from
the environment (.env)."""

from __future__ import annotations

import os

import httpx
from dotenv import load_dotenv
from langchain_azure_ai.chat_models import AzureAIOpenAIApiChatModel
from langchain_openai import ChatOpenAI

# Bound by the research node and by the chat agent (chat._tools, capped by
# chat.MAX_WEB_SEARCHES). Pages come back in the model's context: ~11k input
# tokens per product, hence the deployment's quota raised to 200k tokens/min.
WEB_SEARCH = {
    "type": "web_search",
    "search_context_size": "low",
    # French pages first: the brands' own French sites carry the exact INCI.
    "user_location": {"type": "approximate", "country": "FR"},
}

# Error codes of a question the model's provider refuses: Azure's content filter, and
# the model's own cybersecurity classifier, which prompt injections trip.
REFUSAL_CODES = {"content_filter", "cyber_policy"}


def paused() -> bool:
    """Global kill switch, flipped by an environment variable on the deployment.

    The way public AI side projects die is a four-figure invoice on a Monday morning.
    This is the lever that does not require a deploy to think about.
    """
    load_dotenv()
    return os.environ.get("SKINCARE_PAUSED", "").lower() in ("1", "true", "yes")


def get_llm(model: str | None = None) -> ChatOpenAI:
    """The chat model LLM_PROVIDER names: Azure AI Foundry (`azure`, the default) or any
    OpenAI-format API (`openai`, today DeepSeek).

    `model` names another deployment of the Azure endpoint (the eval's judge): always
    Azure, whatever LLM_PROVIDER says of the agent."""
    load_dotenv()
    if model is None and os.getenv("LLM_PROVIDER", "azure") == "openai":
        return _openai()
    endpoint = os.getenv("AZURE_AI_INFERENCE_ENDPOINT")
    api_key = os.getenv("AZURE_AI_INFERENCE_API_KEY")
    if not endpoint or not api_key:
        raise RuntimeError(
            "Configuration manquante : renseigne AZURE_AI_INFERENCE_ENDPOINT et "
            "AZURE_AI_INFERENCE_API_KEY dans le fichier .env."
        )
    return AzureAIOpenAIApiChatModel(
        endpoint=endpoint,
        credential=api_key,
        model=model or os.getenv("AZURE_AI_INFERENCE_MODEL", "gpt-6-luna"),
        # The Responses API keeps every answer on Azure by default: prompts carry
        # symptoms and profiles, nothing is to be kept outside our own database.
        store=False,
        # Per request, well under jobs.STALE_AFTER: a hung call fails the run instead of
        # leaving its job running (the OpenAI client's default is 600 s).
        timeout=120,
    )


def _openai() -> ChatOpenAI:
    """Chat Completions on OPENAI_BASE_URL, without Azure's Responses API nor its search."""
    base_url = os.getenv("OPENAI_BASE_URL")
    api_key = os.getenv("OPENAI_API_KEY")
    model = os.getenv("OPENAI_MODEL")
    if not base_url or not api_key or not model:
        raise RuntimeError(
            "Configuration manquante : renseigne OPENAI_BASE_URL, OPENAI_API_KEY et "
            "OPENAI_MODEL dans le fichier .env."
        )
    return ChatOpenAI(
        base_url=base_url,
        api_key=api_key,
        model=model,
        timeout=120,
        # DeepSeek's thinking mode refuses the forced tool call of structured output.
        extra_body={"thinking": {"type": "disabled"}} if "deepseek" in base_url else None,
    )


def openai_format(llm) -> bool:
    """True for the `openai` route: no provider-side web search, `web_search()` instead.
    Exact type: Azure's model is a ChatOpenAI subclass, and the tests' fakes are neither."""
    return type(llm) is ChatOpenAI


def web_search(query: str) -> str:
    """Pages found online for `query`, for the `openai` route.

    ponytail: DeepSeek's search API (`/tools/search`); another provider needs its own.
    """
    response = httpx.post(
        os.environ["OPENAI_BASE_URL"].rstrip("/") + "/tools/search",
        headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
        json={"query": query},
        timeout=30,
    )
    response.raise_for_status()
    # A few pages, each cut: they all land in the model's context.
    return "\n\n".join(
        f"{page['url']}\n{page['summary'][:1500]}" for page in response.json()["results"][:4]
    )
