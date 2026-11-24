"""Langfuse tracing, strictly optional.

Without both API keys nothing is emitted and the graph runs identically: a trace is an
observation of the analysis, never a dependency of it. Every other setting (base URL,
environment) is read straight from the environment by the Langfuse SDK.

What the user writes about their skin is health data about a stranger: it is redacted
before it ever leaves the process. See `mask` below.
"""

from __future__ import annotations

import logging
import os

from dotenv import load_dotenv

logger = logging.getLogger(__name__)


def enabled() -> bool:
    load_dotenv()
    return bool(os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY"))


import re

# Everything the user typed about their skin is wrapped in <<< >>> before reaching a
# prompt (see prompts.GUARD), so redacting those blocks covers the rendered prompt, the
# state dictionaries and the chat context in one rule. Product names and ingredients are
# not personal data and stay readable, which is what makes a trace useful at all.
REDACTED = "[masqué]"
_QUOTED = re.compile(r"<<<.*?>>>", re.DOTALL)
# `medical_sign` is the model rephrasing the symptoms for a doctor: health data too, with no
# <<< >>> around it. The model's raw answer is JSON text, so it is also caught as a field.
_PERSONAL_KEYS = frozenset({"symptoms", "profile", "context", "question", "medical_sign"})
_MEDICAL_SIGN_FIELD = re.compile(r'("medical_sign"\s*:\s*)"(?:\\.|[^"\\])+"')


def mask(*, data, **_):
    """Redact the user's free text from every traced input, output and metadata.

    Called once per attribute with the whole value, so it recurses itself. Runs on the
    request thread: it stays a regex and a dict walk, nothing clever.
    """
    if isinstance(data, str):
        data = _QUOTED.sub(f"<<<{REDACTED}>>>", data)
        return _MEDICAL_SIGN_FIELD.sub(rf'\1"{REDACTED}"', data)
    if isinstance(data, dict):
        return {
            key: REDACTED if key in _PERSONAL_KEYS else mask(data=value)
            for key, value in data.items()
        }
    if isinstance(data, (list, tuple)):
        return [mask(data=item) for item in data]
    return data


def client():
    """The masked Langfuse client.

    Always built with `mask`, and always before anything else touches the SDK: a bare
    `get_client()` on a fresh process registers an unmasked singleton that cannot be
    fixed afterwards. Every entry point into Langfuse goes through here.
    """
    from langfuse import Langfuse

    return Langfuse(mask=mask)


def callbacks() -> list:
    """LangChain callbacks feeding Langfuse, or an empty list when tracing is off."""
    if not enabled():
        return []
    try:
        client()
        from langfuse.langchain import CallbackHandler

        return [CallbackHandler()]
    except Exception:
        # Tracing must never take the analysis down with it.
        logger.warning("Langfuse indisponible, l'analyse continue sans trace.", exc_info=True)
        return []


def flush() -> None:
    """Push the pending spans. The server stays alive for days, traces should not wait."""
    if not enabled():
        return
    try:
        client().flush()
    except Exception:
        logger.warning("Envoi des traces Langfuse impossible.", exc_info=True)
