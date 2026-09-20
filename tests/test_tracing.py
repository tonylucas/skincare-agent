"""Tracing is an observation of the analysis, never a dependency of it."""

from __future__ import annotations

import sys
import types

import pytest

from skincare import tracing


def test_tracing_is_off_without_keys():
    assert tracing.enabled() is False
    assert tracing.callbacks() == []
    tracing.flush()  # no-op, must not raise


def test_a_half_configured_project_stays_off(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-fake")
    assert tracing.enabled() is False


def test_both_keys_produce_a_callback_without_reaching_the_network(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "pk-lf-fake")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "sk-lf-fake")
    monkeypatch.setenv("LANGFUSE_BASE_URL", "http://127.0.0.1:1")

    assert len(tracing.callbacks()) == 1
    tracing.flush()  # unreachable host, swallowed


def test_a_broken_langfuse_does_not_break_the_analysis(monkeypatch: pytest.MonkeyPatch):
    def explode():
        raise RuntimeError("langfuse cassé")

    broken = types.ModuleType("langfuse.langchain")
    broken.CallbackHandler = explode
    monkeypatch.setattr(tracing, "enabled", lambda: True)
    monkeypatch.setitem(sys.modules, "langfuse.langchain", broken)

    assert tracing.callbacks() == []


def test_the_mask_redacts_what_the_user_typed_and_keeps_the_rest():
    """Symptoms and profile are health data about a stranger: they never reach Langfuse."""
    assert tracing.mask(data={"symptoms": "acné", "routine": "Lundi — matin: Cleanser"}) == {
        "symptoms": tracing.REDACTED,
        "routine": "Lundi — matin: Cleanser",
    }
    # The rendered prompt is one long string: the <<< >>> framing is what makes it findable.
    rendered = "Symptômes : <<<rougeurs depuis Noël>>>\nRoutine : Cleanser"
    assert tracing.mask(data=rendered) == "Symptômes : <<<[masqué]>>>\nRoutine : Cleanser"
    assert tracing.mask(data=[{"content": "<<<j'ai 35 ans>>>"}]) == [{"content": "<<<[masqué]>>>"}]
