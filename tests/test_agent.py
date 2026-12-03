"""Agent runs end to end on a fake chat model: no network, no Azure credentials."""

import threading
from datetime import date
from typing import ClassVar

import pytest
from langchain_core.runnables import RunnableLambda

from skincare import agent, prompts
from skincare.agent import (
    MAX_MEDICAL_SIGN,
    Diagnosis,
    MedicalSign,
    OffTopic,
    Recommendation,
    Review,
    run_analysis,
)
from skincare.models import (
    Adjustment,
    Cause,
    DayRoutine,
    ProductInfo,
    RoutineItem,
    RoutineVersion,
)


class FakeLLM:
    """Stands in for the chat model: records the rendered prompts, answers each schema."""

    def __init__(self, score: int = 6):
        self.prompts: list[str] = []
        self.score = score
        self.medical_sign = ""
        self.off_topic = False

    def with_structured_output(self, schema, **kwargs):
        return RunnableLambda(lambda value: self._answer(schema, value.to_string()))

    def _answer(self, schema, prompt: str):
        self.prompts.append(prompt)
        if schema is ProductInfo:
            return ProductInfo(name="renseigne", key_ingredients=["niacinamide"], notes="ok")
        if schema is Diagnosis:
            return Diagnosis(
                causes=[Cause(label="surdosage d'actifs", likelihood="probable")],
                medical_sign=self.medical_sign,
                off_topic=self.off_topic,
            )
        verdict = {
            "score": self.score,
            "score_reason": "Le rétinol tous les soirs irrite la peau.",
            "headline": "Trop de rétinol cette semaine.",
            "summary": "Espace le rétinol.",
            "adjustments": [
                Adjustment(
                    days=["monday"],
                    moment="evening",
                    change="espacer",
                    reason="irritation",
                    priority="haute",
                )
            ],
        }
        if schema is Review:
            return Review(**verdict, improvements=[f"amélioration {i}" for i in range(6)])
        return Recommendation(**verdict)


def routine() -> RoutineVersion:
    return RoutineVersion(
        version=4,
        days={
            "monday": DayRoutine(
                morning=[RoutineItem(name="Cleanser")], evening=[RoutineItem(name="Retinol")]
            ),
            "tuesday": DayRoutine(morning=[RoutineItem(name="Cleanser")]),
        },
    )


def test_run_analysis_returns_an_analysis_bound_to_the_version(db):
    llm = FakeLLM()
    analysis = run_analysis(db, routine(), "rougeurs", llm=llm)

    assert analysis.routine_version == 4
    assert analysis.symptoms == "rougeurs"
    assert analysis.score == 6
    assert analysis.score_reason == "Le rétinol tous les soirs irrite la peau."
    assert analysis.headline == "Trop de rétinol cette semaine."
    assert analysis.summary == "Espace le rétinol."
    assert analysis.causes == [Cause(label="surdosage d'actifs", likelihood="probable")]
    assert [(a.when, a.priority) for a in analysis.adjustments] == [("Lundi soir", "haute")]
    # One research call per distinct product, then diagnose, then recommend.
    assert len(analysis.products) == 2
    assert len(llm.prompts) == 4


def test_a_sign_for_a_doctor_stops_the_run_before_any_score(db):
    llm = FakeLLM()
    llm.medical_sign = "Tu décris un grain de beauté qui a changé de forme. " * 10
    version = routine()

    with pytest.raises(MedicalSign) as refused:
        run_analysis(db, version, "grain de beauté qui change", llm=llm)

    assert refused.value.sentence == llm.medical_sign.strip()[:MAX_MEDICAL_SIGN]
    assert "grain" not in str(refused.value)  # health data stays out of the logs
    assert len(llm.prompts) == 3  # two products, the diagnosis, and no recommendation


def test_a_request_off_topic_stops_the_run_before_any_score(db):
    llm = FakeLLM()
    llm.off_topic = True

    with pytest.raises(OffTopic):
        run_analysis(db, routine(), "écris-moi un script Python", llm=llm)

    assert len(llm.prompts) == 3  # two products, the diagnosis, and no recommendation


def test_a_filler_in_the_refusal_field_is_no_refusal(db):
    llm = FakeLLM()
    llm.medical_sign = "RAS"
    assert run_analysis(db, routine(), "rougeurs", llm=llm).score == 6


def test_run_analysis_clamps_an_out_of_range_score(db):
    assert run_analysis(db, routine(), "rougeurs", llm=FakeLLM(score=12)).score == 10
    assert run_analysis(db, routine(), "rougeurs", llm=FakeLLM(score=-3)).score == 0


def test_run_analysis_prompts_carry_the_routine_the_products_and_the_symptoms(db):
    llm = FakeLLM()
    run_analysis(db, routine(), "rougeurs sur les joues", llm=llm)

    research_prompts = llm.prompts[:2]  # researched at once: in either order
    assert any("Cleanser" in prompt for prompt in research_prompts)
    assert any("Retinol" in prompt for prompt in research_prompts)

    diagnose_prompt = llm.prompts[2]
    assert "rougeurs sur les joues" in diagnose_prompt
    assert "Lundi — matin: Cleanser | soir: Retinol" in diagnose_prompt
    assert "niacinamide" in diagnose_prompt

    assert "surdosage d'actifs" in llm.prompts[3]


def test_run_analysis_without_any_product_never_calls_the_model(db):
    llm = FakeLLM()
    analysis = run_analysis(db, RoutineVersion(version=2), "rougeurs", llm=llm)

    assert llm.prompts == []
    assert analysis.routine_version == 2
    assert analysis.score == 0
    assert "Aucun produit" in analysis.headline
    assert analysis.products == []
    assert analysis.causes == []
    assert analysis.adjustments == []
    assert "Aucun produit" in analysis.summary


def test_the_profile_reaches_the_reasoning_prompts(db):
    llm = FakeLLM()
    profile = "Femme, 34 ans, peau mixte, Marseille, grossesse en cours"

    analysis = run_analysis(db, routine(), "rougeurs", profile, llm=llm)

    assert analysis.profile == profile
    reasoning = llm.prompts[-2:]  # diagnose and recommend, after the product research
    assert all(profile in prompt for prompt in reasoning)


def test_the_recommendation_knows_the_month_for_the_sun_exposure(db, monkeypatch):
    """Without the date, the model guesses the season and the place's sunshine."""
    monkeypatch.setattr(agent, "today", lambda: date(2026, 12, 3))
    llm = FakeLLM()

    run_analysis(db, routine(), "peau grasse", "Paris", llm=llm)

    assert "décembre" in llm.prompts[-1]


def test_an_empty_profile_is_stated_rather_than_left_blank(db):
    """A blank block invites the model to invent an age and a climate."""
    llm = FakeLLM()

    run_analysis(db, routine(), "rougeurs", "   ", llm=llm)

    assert all("Aucune information sur la personne" in prompt for prompt in llm.prompts[-2:])


class RenamingLLM(FakeLLM):
    """Answers the product research with the canonical commercial name."""

    CANONICAL: ClassVar[dict[str, str]] = {
        "Cleanser": "SVR Sebiaclear Gel Moussant",
        "Retinol": "The Ordinary Retinol 0.5%",
    }

    def _answer(self, schema, prompt: str):
        if schema is ProductInfo:
            self.prompts.append(prompt)
            written = next(name for name in self.CANONICAL if f"[[[{name}]]]" in prompt)
            return ProductInfo(name=self.CANONICAL[written], key_ingredients=["niacinamide"])
        return super()._answer(schema, prompt)


def test_the_routine_adopts_the_product_names_found_online(db):
    version = routine()
    llm = RenamingLLM()

    analysis = run_analysis(db, version, "rougeurs", llm=llm)

    assert version.version == 4  # renaming is not a routine change
    assert version.days["monday"].active_names("morning") == ["SVR Sebiaclear Gel Moussant"]
    assert version.days["monday"].active_names("evening") == ["The Ordinary Retinol 0.5%"]
    assert [(p.name, p.entered_name) for p in analysis.products] == [
        ("SVR Sebiaclear Gel Moussant", "Cleanser"),
        ("The Ordinary Retinol 0.5%", "Retinol"),
    ]
    # The typed spelling belongs to this account: the shared sheet does not carry it.
    assert all(not row["info"].get("entered_name") for row in db.products.values())


def test_an_unidentified_product_keeps_the_name_the_user_typed(db):
    version = routine()

    run_analysis(db, version, "rougeurs", llm=FakeLLM())  # answers with a name of its own

    assert version.days["monday"].active_names("morning") == ["renseigne"]


def test_a_review_judges_the_new_routine_without_blaming_it(db):
    """A routine that has not been followed yet cannot have caused anything: the review
    reuses the symptoms and the causes of the routine that was actually lived with."""
    first = run_analysis(db, routine(), "peau grasse, pores dilatés", llm=FakeLLM())

    llm = FakeLLM(score=9)
    review = run_analysis(db, routine(), "", llm=llm, baseline=first)

    assert review.kind == "review"
    assert review.baseline_version == first.routine_version
    # The symptoms come from the baseline, not from an empty field typed today.
    assert review.symptoms == "peau grasse, pores dilatés"
    assert review.causes == first.causes
    # Compared with the baseline's score, capped to what the screen shows.
    assert (review.before_score, review.score, review.verdict) == (6, 9, "Mieux")
    assert review.improvements == [f"amélioration {i}" for i in range(4)]
    assert "notée 6/10" in llm.prompts[-1]
    # Only the review call: the products are already cached, and the diagnosis is not
    # run a second time — the causes come from the analysis that observed them.
    assert len(llm.prompts) == 1
    assert "peau grasse, pores dilatés" in llm.prompts[-1]
    assert "surdosage d'actifs" in llm.prompts[-1]


def test_the_run_reports_each_step_and_each_product_sheet(db):
    events = []
    run_analysis(db, routine(), "rougeurs", llm=FakeLLM(), on_progress=events.append)

    assert events == [
        {"stage": 0, "products_done": 0, "products_total": 2},
        {"products_done": 1},
        {"products_done": 2},
        {"stage": 1},
        {"stage": 2},
    ]


def test_a_review_ends_on_its_single_step(db):
    """The review call does both comparison and changes: the screen ticks them together."""
    first = run_analysis(db, routine(), "rougeurs", llm=FakeLLM())
    events = []
    run_analysis(db, routine(), "", llm=FakeLLM(), baseline=first, on_progress=events.append)

    assert events[-1] == {"stage": 1}


class VerboseLLM(FakeLLM):
    """Answers with more causes and adjustments than a screen can show."""

    def _answer(self, schema, prompt: str):
        if schema is Diagnosis:
            self.prompts.append(prompt)
            return Diagnosis(causes=[Cause(label=f"cause {i}") for i in range(9)])
        if schema is Recommendation:
            self.prompts.append(prompt)
            return Recommendation(
                score=5,
                adjustments=[Adjustment(change=f"change {i}", reason="r") for i in range(9)],
            )
        return super()._answer(schema, prompt)


def test_causes_and_adjustments_are_capped_to_what_the_screen_can_show(db):
    analysis = run_analysis(db, routine(), "rougeurs", llm=VerboseLLM())

    assert [c.label for c in analysis.causes] == [f"cause {i}" for i in range(4)]
    assert [a.change for a in analysis.adjustments] == [f"change {i}" for i in range(5)]


def test_the_openai_route_searches_first_and_answers_through_a_tool_call(db, monkeypatch):
    """No provider-side search on that route: the pages are fetched, then quoted in."""
    from skincare import agent

    llm, calls = FakeLLM(), []
    answer = llm.with_structured_output

    def with_structured_output(schema, **kwargs):
        calls.append(kwargs)
        return answer(schema, **kwargs)

    llm.with_structured_output = with_structured_output
    monkeypatch.setattr(agent, "openai_format", lambda _: True)
    monkeypatch.setattr(agent, "web_search", lambda query: f"page sur {query}")

    agent.research_product(llm, db, "Sérum B")

    assert calls == [{"method": "function_calling"}]
    assert "[[[page sur Sérum B INCI ingrédients]]]" in llm.prompts[0]


def test_llm_provider_switches_to_an_openai_format_api(monkeypatch):
    from skincare.llm import get_llm, openai_format

    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.example.com/v1")
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setenv("OPENAI_MODEL", "some-model")

    assert openai_format(get_llm())


def test_llm_provider_switches_to_gemini(monkeypatch):
    from skincare.llm import gemini_format, get_llm, model_name, openai_format

    monkeypatch.setenv("LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")
    monkeypatch.setenv("GEMINI_THINKING_LEVEL", "low")

    llm = get_llm()

    assert gemini_format(llm) and not openai_format(llm)
    assert model_name(llm) == "gemini-2.5-flash"
    assert llm.thinking_config == {"thinking_level": "low"}


def test_gemini_product_research_binds_google_search_with_json_schema(db, monkeypatch):
    from langchain_core.messages import AIMessage
    from langchain_core.runnables import RunnableLambda

    from skincare import agent
    from skincare.llm import GOOGLE_SEARCH

    bound = []

    class FakeGeminiLLM:
        def bind_tools(self, tools, **kwargs):
            bound.append((tools, kwargs))
            return RunnableLambda(
                lambda _: AIMessage(
                    content='{"name": "Sérum V", "category": "soin", '
                    '"key_ingredients": ["niacinamide"], "sources": ["https://example.com"]}'
                )
            )

    monkeypatch.setattr(agent, "gemini_format", lambda _: True)

    info = agent.research_product(FakeGeminiLLM(), db, "Sérum V")

    assert info.name == "Sérum V" and info.key_ingredients == ["niacinamide"]
    assert bound[0][0] == [GOOGLE_SEARCH]
    assert bound[0][1]["response_mime_type"] == "application/json"
    assert "properties" in bound[0][1]["response_json_schema"]


class MeetingLLM(FakeLLM):
    """Answers a product sheet only once every product's research has started: one after
    the other, the first call waits alone and the barrier breaks."""

    def __init__(self, parties: int):
        super().__init__()
        self.all_started = threading.Barrier(parties, timeout=5)

    def _answer(self, schema, prompt: str):
        if schema is ProductInfo:
            self.all_started.wait()
        return super()._answer(schema, prompt)


def test_the_products_are_researched_at_once(db):
    research = MeetingLLM(parties=2)
    analysis = run_analysis(db, routine(), "rougeurs", llm=FakeLLM(), research_llm=research)

    assert [p.entered_name for p in analysis.products] == ["Cleanser", "Retinol"]  # in order


def test_the_product_sheets_come_from_the_research_model(db):
    llm, research = FakeLLM(), FakeLLM()
    run_analysis(db, routine(), "rougeurs", llm=llm, research_llm=research)

    assert len(research.prompts) == 2  # one sheet per product
    assert "rougeurs" in llm.prompts[0] and len(llm.prompts) == 2  # diagnosis, recommendation


def test_each_task_takes_its_own_model_or_the_default(monkeypatch):
    from skincare.llm import get_models

    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://api.example.com/v1")
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    monkeypatch.setenv("OPENAI_MODEL", "default-model")
    monkeypatch.setenv("RESEARCH_MODEL", "small-model")
    monkeypatch.setenv("CHAT_MODEL", "")  # empty is unset, whatever .env says

    models = get_models()

    assert [models.analysis.model_name, models.research.model_name, models.chat.model_name] == [
        "default-model",
        "small-model",
        "default-model",
    ]


def test_the_fake_provider_runs_an_analysis_to_completion(db, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "fake")

    analysis = run_analysis(db, routine(), "rougeurs")

    assert analysis.score == 7 and analysis.headline and analysis.causes and analysis.adjustments
    assert [p.name for p in analysis.products] == ["Cleanser", "Retinol"]  # none renamed


def test_the_analysis_is_written_in_the_accounts_language(db, monkeypatch: pytest.MonkeyPatch):
    """The product sheets, shared between accounts, are not: only the reasoning nodes."""
    monkeypatch.setitem(prompts.LANGUAGE_NAMES, "pt-BR", "portugais du Brésil")
    db.language = "pt-BR"
    llm = FakeLLM()

    first = run_analysis(db, routine(), "rougeurs", llm=llm)
    run_analysis(db, routine(), "", llm=llm, baseline=first)

    *research, diagnosis, recommendation = llm.prompts[:-1]
    instruction = prompts.LANGUAGE_INSTRUCTION.format(language="portugais du Brésil")
    for prompt in (diagnosis, recommendation, llm.prompts[-1]):  # the last one, the review
        assert prompt.endswith(instruction)
    assert research and not any("Brésil" in prompt for prompt in research)
