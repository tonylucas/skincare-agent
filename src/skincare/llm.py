"""Chat model factory. Everything comes from the environment (.env)."""

from __future__ import annotations

import os

from dotenv import load_dotenv
from langchain_azure_ai.chat_models import AzureAIChatCompletionsModel


def get_llm() -> AzureAIChatCompletionsModel:
    """Build the Azure AI chat model from AZURE_AI_INFERENCE_* variables."""
    load_dotenv()
    endpoint = os.getenv("AZURE_AI_INFERENCE_ENDPOINT")
    api_key = os.getenv("AZURE_AI_INFERENCE_API_KEY")
    if not endpoint or not api_key:
        raise RuntimeError(
            "Configuration manquante : renseigne AZURE_AI_INFERENCE_ENDPOINT et "
            "AZURE_AI_INFERENCE_API_KEY dans le fichier .env."
        )
    return AzureAIChatCompletionsModel(
        endpoint=endpoint,
        credential=api_key,
        model=os.getenv("AZURE_AI_INFERENCE_MODEL", "gpt-6-luna"),
        # Per request, well under jobs.STALE_AFTER: a hung call fails the run instead of
        # leaving its job running (the OpenAI client's default is 600 s).
        timeout=120,
    )
