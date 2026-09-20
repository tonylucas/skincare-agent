"""The chat must stay cheap, tied to one version, and never leak the product sheets."""

from __future__ import annotations

from langchain_core.messages import AIMessage

from skincare import chat
from skincare.models import (
    Adjustment,
    Analysis,
    ChatMessage,
    DayRoutine,
    ProductInfo,
    RoutineVersion,
    Store,
)


class FakeChatModel:
    def __init__(self) -> None:
        self.calls: list[list] = []

    def invoke(self, messages, config=None):
        self.calls.append(messages)
        return AIMessage("Espace le rétinol à deux fois par semaine.")


def version() -> RoutineVersion:
    return RoutineVersion(
        version=3, days={"monday": DayRoutine(morning="Cleanser", evening="Retinol")}
    )


def analysis() -> Analysis:
    return Analysis(
        routine_version=3,
        symptoms="rougeurs",
        profile="Homme, 35 ans, Lyon",
        score=4,
        headline="Barrière fragilisée",
        summary="Trop d'actifs le soir.",
        causes=["surdosage de rétinol"],
        adjustments=[
            Adjustment(target="Lundi soir", change="espacer", reason="irritation", priority="haute")
        ],
        products=[
            ProductInfo(
                name="Retinol 0.3%",
                key_ingredients=["Rétinol : rétinoïde puissant qui accélère le renouvellement"],
                notes="Très longue note détaillée " * 40,
                sources=["https://example.com/fiche"],
            )
        ],
    )


def test_context_keeps_the_reasoning_and_drops_the_product_sheets():
    context = chat.build_context(version(), analysis())

    assert "surdosage de rétinol" in context  # causes
    assert "Lundi soir" in context  # adjustments
    assert "4/10" in context  # verdict
    assert "Retinol 0.3%" in context and "Rétinol" in context  # product name and active
    assert "Très longue note" not in context  # the sheet itself
    assert "https://example.com/fiche" not in context  # nor its sources


def test_context_without_an_analysis_says_so_rather_than_pretending():
    context = chat.build_context(version(), None)

    assert "Aucune analyse" in context
    assert "Retinol" in context  # the routine is still there


def test_only_the_last_turns_are_resent_to_the_model():
    model = FakeChatModel()
    history = [ChatMessage(role="user", content=f"question {i}") for i in range(30)]

    chat.answer("et le SPF ?", history, "CONTEXTE", llm=model)

    sent = model.calls[0]
    # one system message + the window + the new question
    assert len(sent) == chat.HISTORY_WINDOW + 2
    assert "Tu n'es pas médecin" in sent[0].content
    assert "CONTEXTE" in sent[0].content
    # Quoted like every other free-text field, so the Langfuse mask catches it.
    assert sent[-1].content == "<<<et le SPF ?>>>"
    assert sent[1].content == "<<<question 20>>>"


def test_a_conversation_belongs_to_one_routine_version():
    store = Store()
    store.add_message(1, "user", "question sur V1")
    store.add_message(2, "user", "question sur V2")

    assert [m.content for m in store.messages_for(1)] == ["question sur V1"]
    assert [m.content for m in store.messages_for(2)] == ["question sur V2"]
    assert store.messages_for(3) == []
    assert len(store.conversations) == 2


def test_looking_at_an_empty_conversation_does_not_create_one():
    store = Store()

    assert store.messages_for(7) == []
    assert store.conversations == []


def test_a_conversation_survives_the_json_round_trip():
    store = Store()
    store.add_message(2, "user", "pourquoi ce score ?")
    store.add_message(2, "assistant", "à cause du rétinol")

    reloaded = Store.model_validate_json(store.model_dump_json())

    assert [(m.role, m.content) for m in reloaded.messages_for(2)] == [
        ("user", "pourquoi ce score ?"),
        ("assistant", "à cause du rétinol"),
    ]
