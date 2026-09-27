"""Chat model factory. Everything comes from the environment (.env)."""

from __future__ import annotations

import os

from dotenv import load_dotenv
from langchain_azure_ai.chat_models import AzureAIOpenAIApiChatModel

# Bound by the research node only. Pages come back in the model's context: ~11k input
# tokens per product, hence the deployment's quota raised to 200k tokens/min.
WEB_SEARCH = {
    "type": "web_search",
    "search_context_size": "low",
    # French pages first: the brands' own French sites carry the exact INCI.
    "user_location": {"type": "approximate", "country": "FR"},
}


def get_llm() -> AzureAIOpenAIApiChatModel:
    """Build the Azure AI chat model (Responses API) from AZURE_AI_INFERENCE_* variables."""
    load_dotenv()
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
        model=os.getenv("AZURE_AI_INFERENCE_MODEL", "gpt-6-luna"),
        # The Responses API keeps every answer on Azure by default: prompts carry
        # symptoms and profiles, nothing is to be kept outside our own database.
        store=False,
        # Per request, well under jobs.STALE_AFTER: a hung call fails the run instead of
        # leaving its job running (the OpenAI client's default is 600 s).
        timeout=120,
    )
