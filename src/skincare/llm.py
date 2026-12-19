"""Chat model factory, and the kill switch that stops calling it. Everything comes from
the environment (.env)."""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from typing import Literal

import httpx
import openai
from dotenv import load_dotenv
from langchain_azure_ai.chat_models import AzureAIOpenAIApiChatModel
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langchain_core.runnables import RunnableLambda
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import ChatOpenAI
from langchain_openai.chat_models.base import OpenAIRefusalError

# Bound by the research node and by the chat agent (chat.tools.agent_tools, capped by
# chat.tools.MAX_WEB_SEARCHES). Pages come back in the model's context: ~11k input
# tokens per product, hence the deployment's quota raised to 200k tokens/min.
WEB_SEARCH = {
    "type": "web_search",
    "search_context_size": "low",
    # French pages first: the brands' own French sites carry the exact INCI. The product
    # sheets are shared between accounts, so they keep it; the chat's search, which finds
    # products to buy, takes the account's country (search_country).
    "user_location": {"type": "approximate", "country": "FR"},
}

# Native Google Search grounding on the `gemini` route (Google AI Studio).
GOOGLE_SEARCH = {"google_search": {}}


def search_country(language: str) -> str:
    """The web search's country for a language: its region (`pt-BR` -> BR)."""
    return language.partition("-")[2]


# Error codes / finish reasons of a question the model's provider refuses: Azure's content
# filter, its cybersecurity classifier (which prompt injections trip), and Gemini's safety.
REFUSAL_CODES = {"content_filter", "cyber_policy", "SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST"}

FailureKind = Literal["filtered", "saturated", "unavailable"]


def failure_kind(error: Exception) -> FailureKind | None:
    """Classify a provider exception so callers (`jobs`) never import a provider SDK.
    Returns None for unexpected errors on our side."""
    if getattr(error, "code", None) in REFUSAL_CODES:
        return "filtered"
    if isinstance(error, openai.RateLimitError):
        return "saturated"
    # A timeout is an APIConnectionError. A refusal of the model itself counts as an
    # outage until off-topic questions have their own refusal (TAC-176).
    if isinstance(
        error, (openai.APIConnectionError, openai.InternalServerError, OpenAIRefusalError)
    ):
        return "unavailable"
    return None


def paused() -> bool:
    """Global kill switch, flipped by an environment variable on the deployment.

    The way public AI side projects die is a four-figure invoice on a Monday morning.
    This is the lever that does not require a deploy to think about.
    """
    load_dotenv()
    return os.environ.get("SKINCARE_PAUSED", "").lower() in ("1", "true", "yes")


# The analysis takes the provider's model (AZURE_AI_INFERENCE_MODEL, GEMINI_MODEL, or
# OPENAI_MODEL); these variables give another task a model of its own, unset = the same one.
TASK_MODELS = {
    "research": "RESEARCH_MODEL",  # product sheets, with a web search
    "chat": "CHAT_MODEL",  # the chat about an analysis, and its suggestions
}


@dataclass(frozen=True)
class Models:
    """One chat model per task. The provider (LLM_PROVIDER) is shared: only the model
    changes from one task to the next."""

    analysis: BaseChatModel  # diagnosis, recommendation, review
    research: BaseChatModel
    chat: BaseChatModel

    @classmethod
    def same(cls, llm) -> Models:
        return cls(llm, llm, llm)


def get_models() -> Models:
    """The provider's model for the analysis, each other task's from its variable."""
    load_dotenv()
    tasks = {task: get_llm(os.getenv(var) or None) for task, var in TASK_MODELS.items()}
    return Models(analysis=get_llm(), **tasks)


def get_llm(model: str | None = None, *, provider: str | None = None) -> BaseChatModel:
    """A chat model on LLM_PROVIDER: Azure AI Foundry (`azure`, the default), Google AI
    Studio (`gemini`, with Google Search grounding), any OpenAI-format API (`openai`,
    today DeepSeek), or a frozen one (`fake`, for the E2E).

    `model` names another model than the provider's default. `provider` overrides
    LLM_PROVIDER: the eval's judge stays on Azure, whatever the agent runs on."""
    load_dotenv()
    provider = provider or os.getenv("LLM_PROVIDER", "azure")
    if provider == "fake":
        return FakeModel(responses=["Réponse figée du faux modèle."])
    if provider == "gemini":
        return _gemini(model)
    if provider == "openai":
        return _openai(model)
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
        model=model or os.getenv("AZURE_AI_INFERENCE_MODEL", "gpt-6.1-terra"),
        # The Responses API keeps every answer on Azure by default: prompts carry
        # symptoms and profiles, nothing is to be kept outside our own database.
        store=False,
        # Per request, well under jobs.STALE_AFTER: a hung call fails the run instead of
        # leaving its job running (the OpenAI client's default is 600 s).
        timeout=120,
    )


def _gemini(model: str | None = None) -> ChatGoogleGenerativeAI:
    """Gemini via Google AI Studio (Gemini Developer API), with native Google Search."""
    api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError(
            "Configuration manquante : renseigne GEMINI_API_KEY dans le fichier .env."
        )
    thinking_level = os.getenv("GEMINI_THINKING_LEVEL") or None
    return ChatGoogleGenerativeAI(
        model=model or os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        api_key=api_key,
        thinking_config={"thinking_level": thinking_level} if thinking_level else None,
        timeout=120,
    )


def _openai(model: str | None = None) -> ChatOpenAI:
    """Chat Completions on OPENAI_BASE_URL, without Azure's Responses API nor its search."""
    base_url = os.getenv("OPENAI_BASE_URL")
    api_key = os.getenv("OPENAI_API_KEY")
    model = model or os.getenv("OPENAI_MODEL")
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


# The fake model's structured answers, by schema name; a schema left out gets its defaults.
FAKE_VERDICT = {
    "score": 7,
    "score_reason": "Routine bien tolérée, seulement un confort à ajouter.",
    "headline": "Une routine douce, à garder.",
    "summary": "Ta routine est simple et bien tolérée.",
    "adjustments": [{"change": "Ajoute un écran solaire le matin.", "reason": "Protéger."}],
}
FAKE_ANSWERS = {
    "Diagnosis": {"causes": [{"label": "Peau sèche en hiver", "likelihood": "possible"}]},
    "Recommendation": FAKE_VERDICT,
    "Review": FAKE_VERDICT,
}


class FakeModel(FakeListChatModel):
    """LLM_PROVIDER=fake: no network, no key. Free text cycles through `responses`, tools
    are never called, structured output is frozen: an analysis runs to completion."""

    def bind_tools(self, tools, **kwargs):
        return self

    def with_structured_output(self, schema, **kwargs):
        def answer(prompt) -> object:
            if schema.__name__ == "ProductInfo":
                # Its own name back, so no product is renamed: the prompt's last [[[ ]]]
                # block, after the guard's mention of the markers.
                name = re.findall(r"\[\[\[(.*?)\]\]\]", prompt.to_string(), re.DOTALL)[-1]
                return schema(name=name, key_ingredients=["glycérine"])
            return schema.model_validate(FAKE_ANSWERS.get(schema.__name__, {}))

        return RunnableLambda(answer)


def openai_format(llm) -> bool:
    """True for the `openai` route: no provider-side web search, `web_search()` instead.
    Exact type: Azure's model is a ChatOpenAI subclass, and the tests' fakes are neither."""
    return type(llm) is ChatOpenAI


def gemini_format(llm) -> bool:
    """True for the `gemini` route: Gemini via Google AI Studio with native Google Search."""
    return isinstance(llm, ChatGoogleGenerativeAI)


def model_name(llm) -> str:
    """The model identifier, whichever LangChain chat model class wraps it."""
    return getattr(llm, "model_name", None) or getattr(llm, "model", "")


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
