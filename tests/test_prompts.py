"""Prompt management must degrade to the hardcoded text without ever calling the network."""

from __future__ import annotations

import pytest

from skincare import prompts


class FakePrompt:
    """Minimal stand-in for a Langfuse TextPromptClient."""

    def __init__(self, text: str) -> None:
        self.text = text

    def get_langchain_prompt(self) -> str:
        return self.text


@pytest.fixture(autouse=True)
def forget_failures():
    prompts._unavailable_until.clear()


def test_template_falls_back_without_keys():
    assert prompts.template("x", "Bonjour {{name}}").format(name="Tony") == "Bonjour Tony"


@pytest.mark.parametrize("name", sorted(prompts.FALLBACKS))
def test_every_fallback_is_a_valid_template(name: str):
    assert prompts.template(name).input_variables


def test_the_recommendation_prompt_states_the_score_scale():
    rendered = prompts.template("skincare/routine-recommendation")
    assert "score" in rendered.template and "headline" in rendered.template
    assert "0 à 2" in rendered.template and "9 à 10" in rendered.template


def test_a_langfuse_prompt_is_used_and_linked_to_the_trace(monkeypatch: pytest.MonkeyPatch):
    remote = FakePrompt("Bonjour {name}, ça va ?")
    monkeypatch.setattr(prompts, "_fetch", lambda name: remote)

    rendered = prompts.template("x", "Bonjour {{name}}")

    assert rendered.format(name="Tony") == "Bonjour Tony, ça va ?"
    assert rendered.metadata["langfuse_prompt"] is remote


def test_a_renamed_variable_falls_back_instead_of_raising(monkeypatch: pytest.MonkeyPatch):
    """Editing a prompt in Langfuse is the whole point; it must never break an analysis."""
    monkeypatch.setattr(prompts, "_fetch", lambda name: FakePrompt("Bonjour {prenom}"))

    rendered = prompts.template("x", "Bonjour {{name}}")

    assert rendered.input_variables == ["name"]
    assert rendered.metadata is None  # the local text, not the remote one


def test_a_malformed_prompt_falls_back_instead_of_raising(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(prompts, "_fetch", lambda name: FakePrompt("Bonjour {name"))

    assert prompts.template("x", "Bonjour {{name}}").format(name="Tony") == "Bonjour Tony"


def test_an_unreachable_langfuse_is_only_tried_once_per_ttl(monkeypatch: pytest.MonkeyPatch):
    """Three nodes must not each pay the network timeout of a firewalled host."""
    calls = []

    def exploding_client():
        calls.append(1)
        raise OSError("hôte injoignable")

    monkeypatch.setattr(prompts.tracing, "enabled", lambda: True)
    monkeypatch.setitem(
        __import__("sys").modules,
        "langfuse",
        _module_with_client(exploding_client),
    )

    for _ in range(3):
        assert prompts.template("skincare/routine-diagnosis").input_variables
    assert len(calls) == 1


def _module_with_client(factory):
    import types

    module = types.ModuleType("langfuse")
    module.get_client = factory
    return module
