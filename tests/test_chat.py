"""The chat must stay cheap, tied to one version, and never leak the product sheets."""

from __future__ import annotations

import json

from conftest import FakeDatabase
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.runnables import RunnableLambda
from test_agent import FakeLLM as AgentLLM

from skincare import chat, product_cache
from skincare.models import (
    Adjustment,
    Analysis,
    Cause,
    ChatMessage,
    DayRoutine,
    ProductInfo,
    RoutineItem,
    RoutineVersion,
)


class FakeChatModel:
    def __init__(self) -> None:
        self.calls: list[list] = []

    def bind_tools(self, tools, **kwargs):
        return self

    def invoke(self, messages, config=None, **kwargs):
        self.calls.append(messages)
        return AIMessage('{"reply": "Espace le rétinol à deux fois par semaine."}')


class LookupModel(AgentLLM):
    """Asks for the sheet of each name in `lookups`, one round each, then answers."""

    def __init__(self, *lookups: str, proposes: tuple[str, ...] = ()) -> None:
        super().__init__()
        self.lookups = list(lookups)
        self.proposes = list(proposes)
        self.calls: list[list] = []

    def bind_tools(self, tools, **kwargs):
        return self

    def invoke(self, messages, config=None, **kwargs):
        self.calls.append(list(messages))
        if self.lookups:
            name = self.lookups.pop(0)
            call = {"name": "product_sheet", "args": {"name": name}, "id": name}
            return AIMessage("", tool_calls=[call])
        return AIMessage(json.dumps({"reply": "Voilà.", "products": self.proposes}))


def version() -> RoutineVersion:
    return RoutineVersion(
        version=3,
        days={
            "monday": DayRoutine(
                morning=[RoutineItem(name="Cleanser")], evening=[RoutineItem(name="Retinol")]
            )
        },
    )


def analysis() -> Analysis:
    return Analysis(
        routine_version=3,
        symptoms="rougeurs",
        profile="Homme, 35 ans, Lyon",
        score=4,
        headline="Barrière fragilisée",
        summary="Trop d'actifs le soir.",
        causes=[Cause(label="surdosage de rétinol")],
        adjustments=[
            Adjustment(
                days=["monday"],
                moment="evening",
                change="espacer",
                reason="irritation",
                priority="haute",
            )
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

    chat.answer("et le SPF ?", history, "CONTEXTE", db=FakeDatabase(), llm=model)

    sent = model.calls[0]
    # one system message + the window + the new question
    assert len(sent) == chat.HISTORY_WINDOW + 2
    assert "Tu n'es pas médecin" in sent[0].content
    assert "CONTEXTE" in sent[0].content
    # Quoted like every other free-text field, so the Langfuse mask catches it.
    assert sent[-1].content == "<<<et le SPF ?>>>"
    assert sent[1].content == "<<<question 20>>>"


def tool_replies(model: LookupModel) -> list[str]:
    return [m.content for m in model.calls[-1] if isinstance(m, ToolMessage)]


def test_a_mentioned_product_is_researched_once_then_read_from_the_cache():
    db = FakeDatabase()
    model = LookupModel("SVR Sebiaclear gel")

    assert chat.answer("et le SVR ?", [], "CONTEXTE", db=db, llm=model).reply == "Voilà."
    # The analysis's research: the same prompt, the name quoted as untrusted.
    assert "[[[SVR Sebiaclear gel]]]" in model.prompts[0]
    assert product_cache.get(db, "SVR Sebiaclear gel") is not None
    # Quoted as data in the conversation, like the sheets in the analysis.
    assert tool_replies(model)[0].startswith("[[[") and "niacinamide" in tool_replies(model)[0]

    again = LookupModel("SVR Sebiaclear gel")
    chat.answer("et le SVR ?", [], "CONTEXTE", db=db, llm=again)
    assert again.prompts == []  # no second search


def test_an_unclear_name_asks_for_the_full_name_and_is_never_cached():
    db = FakeDatabase()
    model = LookupModel("crème Nivea")
    model.with_structured_output = lambda schema, **kwargs: RunnableLambda(
        lambda value: ProductInfo(name="crème Nivea", category="ambigu")
    )

    chat.answer("et ma crème Nivea ?", [], "CONTEXTE", db=db, llm=model)

    assert "nom complet" in tool_replies(model)[0]
    assert product_cache.get(db, "crème Nivea") is None


def test_tool_calls_stop_at_the_cap_and_the_model_still_answers():
    model = LookupModel("Produit A", "Produit B", "Produit C")

    assert chat.answer("compare", [], "CONTEXTE", db=FakeDatabase(), llm=model).reply == "Voilà."

    assert len(model.prompts) == chat.MAX_TOOL_CALLS  # searches actually run
    assert "Produit C" not in tool_replies(model)[-1]  # the third one was refused


def test_only_products_whose_sheet_was_found_are_proposed():
    model = LookupModel("SVR Sebiaclear gel", proposes=("renseigne", "Produit inventé"))

    reply = chat.answer("propose", [], "CONTEXTE", db=FakeDatabase(), llm=model)

    # The fake research names every sheet "renseigne"; the other name was never checked.
    assert reply.products == ["renseigne"]


def test_her_products_outside_the_routine_come_first_with_their_actives():
    db = FakeDatabase()
    sheet = product_cache.put(
        db,
        "SVR gel",
        ProductInfo(name="SVR Sebiaclear Gel", key_ingredients=["Acide salicylique : exfoliant"]),
    )
    db.own_product("SVR gel", sheet.key)
    db.own_product("Baume maison")  # no sheet
    db.own_product("Retinol")  # in the routine already

    owned = chat.owned_outside(db, version())
    context = chat.build_context(version(), analysis(), owned)

    assert sorted(name for name, _ in owned) == ["Baume maison", "SVR gel"]
    block = context.split("SES AUTRES PRODUITS")[1].split("]]]")[0]
    # Her own names, the ones a button adds; quoted as untrusted data.
    assert "- SVR gel : Acide salicylique" in block
    assert "- Baume maison : actifs inconnus" in block
    assert "Retinol" not in block


def test_only_her_products_offered_in_the_context_can_be_proposed_unchecked():
    model = LookupModel(proposes=("Baume maison", "Retinol"))

    reply = chat.answer(
        "propose", [], "CONTEXTE", db=FakeDatabase(), owned=["Baume maison"], llm=model
    )

    # Retinol is hers too, but already in the routine: not offered, so no button.
    assert reply.products == ["Baume maison"]
    assert model.prompts == []


def test_a_disabled_routine_product_counts_as_unused_and_the_others_never_appear():
    db = FakeDatabase()
    week = version()
    week.days["monday"].evening.append(RoutineItem(name="Masque", active=False))
    for name in ("Cleanser", "Retinol", "Masque", "Toner"):
        db.own_product(name)

    names = [name for name, _ in chat.owned_outside(db, week)]

    # Every product listed is one she does not apply this week, as the block title says.
    assert sorted(names) == ["Masque", "Toner"]
