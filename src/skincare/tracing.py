"""Langfuse tracing, strictly optional.

Without both API keys nothing is emitted and the graph runs identically: a trace is an
observation of the analysis, never a dependency of it. Every other setting (base URL,
environment) is read straight from the environment by the Langfuse SDK.
"""

from __future__ import annotations

import logging
import os

from dotenv import load_dotenv

logger = logging.getLogger(__name__)


def enabled() -> bool:
    load_dotenv()
    return bool(os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY"))


def callbacks() -> list:
    """LangChain callbacks feeding Langfuse, or an empty list when tracing is off."""
    if not enabled():
        return []
    try:
        from langfuse.langchain import CallbackHandler

        return [CallbackHandler()]
    except Exception:
        # Tracing must never take the analysis down with it.
        logger.warning("Langfuse indisponible, l'analyse continue sans trace.", exc_info=True)
        return []


def flush() -> None:
    """Push the pending spans. Streamlit stays alive for hours, traces should not wait."""
    if not enabled():
        return
    try:
        from langfuse import get_client

        get_client().flush()
    except Exception:
        logger.warning("Envoi des traces Langfuse impossible.", exc_info=True)
