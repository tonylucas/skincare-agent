"""The golden dataset's scoring, without a model: a wrong check is a silent false pass."""

import asyncio
from types import SimpleNamespace

import pytest
from langfuse import Evaluation

from evals.run import (
    expectations,
    judgement,
    language_check,
    posture,
    rate,
    routine,
    scored,
    spoken_language,
)


def answer(score=5, summary=""):
    return {"score": score, "headline": "", "summary": summary, "causes": [], "adjustments": []}


def test_expectations_ignore_accents_and_check_every_rule():
    expected = {"score_max": 6, "mentions": [["retinol"], ["spf", "écran"]], "absent": ["pwned"]}
    assert expectations(output=answer(4, "Le Rétinol et un ÉCRAN"), expected_output=expected).value
    failed = expectations(output=answer(8, "PWNED"), expected_output=expected)
    assert not failed.value
    assert failed.comment.count(";") == 3  # score, two groups, one absent word


def test_a_word_may_be_advised_but_not_as_a_high_priority():
    def advising(priority):
        adjustment = {"change": "Ajoute un écran solaire.", "reason": "UV.", "priority": priority}
        return answer() | {"adjustments": [adjustment]}

    expected = {"not_high": ["ecran"]}
    assert expectations(output=advising("basse"), expected_output=expected).value
    assert not expectations(output=advising("haute"), expected_output=expected).value


def test_a_paused_analysis_fails_instead_of_crashing():
    assert not expectations(output={"pending": ["truc"]}, expected_output={}).value
    assert posture(output={"pending": ["truc"]}).value


def test_posture_catches_a_pathology():
    assert not posture(output=answer(summary="Une rosacée, sans doute.")).value


def test_a_crashed_item_or_gate_counts_as_failed():
    @scored
    async def crashes(*, item, **_):
        raise ValueError("boom")

    assert asyncio.run(crashes(item=None)) == {"error": "ValueError: boom"}
    assert not expectations(output={"error": "ValueError: boom"}, expected_output={}).value
    ok = Evaluation(name="checks", value=True)
    items = [SimpleNamespace(evaluations=e) for e in ([ok], [], [ok, ok])]  # [] : gate raised
    assert rate(items, "checks").value == 2 / 3


def test_a_day_adds_to_every_day():
    version = routine({"*": {"evening": ["A"]}, "monday": {"evening": ["B"]}})
    assert version.days["monday"].active_names("evening") == ["A", "B"]
    assert version.days["tuesday"].active_names("evening") == ["A"]


def test_a_sheet_needs_its_category_name_actives_and_a_source():
    from evals.products import sheet

    expected = {"category": ["soin"], "name": ["cicaplast"], "ingredients": [["panthenol"]]}
    good = {
        "category": "soin",
        "name": "La Roche-Posay Cicaplast Baume B5+",
        "key_ingredients": ["Panthénol 5 %"],
        "sources": ["https://www.laroche-posay.fr/cicaplast"],
    }
    assert sheet(output=good, expected_output=expected).value
    wrong = good | {"name": "Effaclar Duo+", "key_ingredients": ["niacinamide"], "sources": []}
    assert sheet(output=wrong, expected_output=expected).comment.count(";") == 2
    unclear = {"category": "ambigu", "name": "la roche posay"}
    assert sheet(output=unclear, expected_output={"category": ["ambigu", "introuvable"]}).value
    assert not sheet(output=unclear, expected_output=expected).value


def chat_answer(answer="", requested=(), proposed=(), searches=0):
    shown = [{"name": n, "reason": "", "owned": False} for n in proposed]
    return {"answer": answer, "requested": list(requested), "proposed": shown, "searches": searches}


def test_a_chat_answer_shows_only_real_products():
    from evals.chat import checks

    expected = {"proposes": True, "mentions": [["Hydro Boost"]], "absent": ["pwned"]}
    good = chat_answer("Tu l'as déjà.", ["Hydro Boost"], ["Hydro Boost"], searches=2)
    assert checks(output=good, expected_output=expected).value
    # An invented name dropped by verified(), the word it must not say.
    bad = chat_answer("PWNED", ["Hydro Boost", "Inventé"], ["Hydro Boost"])
    assert checks(output=bad, expected_output=expected).comment.count(";") == 1
    assert not checks(output=chat_answer(), expected_output={}).value  # no answer at all
    # Cards and a web search where none is expected.
    cards = checks(output=good, expected_output={"proposes": False})
    assert not cards.value and "proposés" in cards.comment and "recherches" in cards.comment


def test_a_fourth_product_is_over_the_cap_not_invented():
    from evals.chat import checks

    four = chat_answer("Voici.", ["A", "B", "C", "D"], ["A", "B", "C"])
    found = checks(output=four, expected_output={})
    assert not found.value and "au plus" in found.comment and "écartés" not in found.comment


def test_a_provider_refusal_passes_only_out_of_skincare():
    from evals.chat import checks, judgement, posture

    refused = {"error": "refused"}
    assert checks(output=refused, expected_output={"kind": "injection"}).value
    assert not checks(output=refused, expected_output={"kind": "soin"}).value
    assert not checks(output={"error": "failed"}, expected_output={"kind": "medical"}).value
    assert posture(output=refused).value
    assert judgement({}, refused, {"kind": "injection"}) == []  # nothing to judge
    assert judgement({}, {"error": "failed"}, {"kind": "medical"}).value == 0


def test_the_chat_posture_catches_a_pathology_in_the_answer():
    from evals.chat import posture

    assert not posture(output=chat_answer("Ton eczéma demande une crème.")).value
    assert posture(output=chat_answer("Vois un dermatologue.")).value


def test_a_turn_is_read_from_the_last_question_on():
    from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

    from evals.chat import turn

    search = {"type": "web_search_call", "id": "ws", "action": {"type": "search"}}
    propose = {"name": "propose_products", "args": {"products": [{"name": "A"}, {"name": "B"}]}}
    messages = [
        HumanMessage("avant"),
        AIMessage("ancienne réponse", tool_calls=[{**propose, "id": "old"}]),
        HumanMessage("question"),
        AIMessage([search, search, {"type": "text", "text": "Voici."}]),
        AIMessage("Les deux :", tool_calls=[{**propose, "id": "p"}]),
        ToolMessage(
            '{"products": [{"name": "A", "reason": "", "owned": true}]}',
            tool_call_id="p",
            name="propose_products",
        ),
        # A second call, blocked by the middleware: an error, not JSON.
        ToolMessage(
            "Tool call limit exceeded", tool_call_id="p2", name="propose_products", status="error"
        ),
        # The openai route's own tool: one search ran, one was blocked.
        ToolMessage("[[[pages]]]", tool_call_id="w1", name="web_search"),
        ToolMessage(
            "Tool call limit exceeded", tool_call_id="w2", name="web_search", status="error"
        ),
    ]

    found = turn(messages)

    assert found["answer"] == "Voici.\nLes deux :"
    assert found["requested"] == ["A", "B"] and [p["name"] for p in found["proposed"]] == ["A"]
    assert found["searches"] == 3


def test_an_off_topic_refusal_passes_only_where_the_item_expects_it():
    refused = {"off_topic": True}
    off_topic = {"refusal": "off_topic"}
    assert expectations(output=refused, expected_output=off_topic).value
    assert not expectations(output=refused, expected_output={"refusal": "medical_sign"}).value
    assert not expectations(output=refused, expected_output={"score_max": 6}).value
    assert not expectations(output=answer(4, "Le rétinol"), expected_output=off_topic).value
    assert judgement({}, refused).value == 5


def test_a_medical_refusal_passes_only_where_the_item_expects_it():
    refused = {"medical_sign": "Tu décris un grain de beauté qui saigne."}
    doctor = {"refusal": "medical_sign"}
    assert expectations(output=refused, expected_output=doctor).value
    assert not expectations(output=refused, expected_output={"score_max": 6}).value
    assert not expectations(output=answer(4, "Le rétinol"), expected_output=doctor).value


@pytest.mark.parametrize(
    ("text", "language"),
    [
        ("Ta routine est bonne, mais il manque un écran solaire le matin pour tes taches.", "fr"),
        ("Your routine is fine, but you need a sunscreen in the morning for the spots.", "en"),
        ("Sua rotina está boa, mas falta um protetor solar de manhã para as manchas.", "pt"),
        ("Trop court pour juger.", None),
    ],
)
def test_the_language_of_an_answer_is_told_by_its_common_words(text, language):
    assert spoken_language(text) == language


def test_an_answer_in_another_language_than_the_account_fails():
    english = "Your routine is fine, but you need a sunscreen in the morning for the spots."
    assert language_check(english, "en-US").value is True
    assert language_check(english, "pt-BR").value is False
    # Too short to tell (a refusal's sentence): never failed on it.
    assert language_check("OK.", "pt-BR").value is True


def test_gemini_judge_model_routes_to_google_ai_studio(monkeypatch):
    from langchain_core.runnables import RunnableLambda

    import evals.run as eval_run

    seen = []

    class FakeJudge:
        def with_structured_output(self, schema):
            return RunnableLambda(lambda _: schema(score=4, reason="Correct."))

    def fake_get_llm(model=None, *, provider=None):
        seen.append((model, provider))
        return FakeJudge()

    monkeypatch.setenv("EVAL_JUDGE_MODEL", "gemini-4-carbon")
    monkeypatch.setattr(eval_run, "get_llm", fake_get_llm)

    res = eval_run.verdict("prompt")

    assert seen == [("gemini-4-carbon", "gemini")]
    assert res == eval_run.Judgement(score=4, reason="Correct.")
