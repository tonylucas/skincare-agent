"""Agent runs end to end on a fake chat model: no network, no Azure credentials."""

from langchain_core.runnables import RunnableLambda

from skincare.agent import Diagnosis, Recommendation, run_analysis
from skincare.models import Adjustment, DayRoutine, ProductInfo, RoutineVersion


class FakeLLM:
    """Stands in for the chat model: records the rendered prompts, answers each schema."""

    def __init__(self, score: int = 6):
        self.prompts: list[str] = []
        self.score = score

    def with_structured_output(self, schema):
        return RunnableLambda(lambda value: self._answer(schema, value.to_string()))

    def _answer(self, schema, prompt: str):
        self.prompts.append(prompt)
        if schema is ProductInfo:
            return ProductInfo(name="renseigne", key_ingredients=["niacinamide"], notes="ok")
        if schema is Diagnosis:
            return Diagnosis(causes=["surdosage d'actifs"])
        return Recommendation(
            score=self.score,
            headline="Trop de rétinol cette semaine.",
            summary="Espace le rétinol.",
            adjustments=[
                Adjustment(
                    target="Lundi soir",
                    change="espacer",
                    reason="irritation",
                    priority="haute",
                )
            ],
        )


def routine() -> RoutineVersion:
    return RoutineVersion(
        version=4,
        days={
            "monday": DayRoutine(morning="Cleanser", evening="Retinol"),
            "tuesday": DayRoutine(morning="Cleanser"),
        },
    )


def test_run_analysis_returns_an_analysis_bound_to_the_version():
    llm = FakeLLM()
    analysis = run_analysis(routine(), "rougeurs", llm=llm)

    assert analysis.routine_version == 4
    assert analysis.symptoms == "rougeurs"
    assert analysis.score == 6
    assert analysis.headline == "Trop de rétinol cette semaine."
    assert analysis.summary == "Espace le rétinol."
    assert analysis.causes == ["surdosage d'actifs"]
    assert [(a.target, a.priority) for a in analysis.adjustments] == [("Lundi soir", "haute")]
    # One research call per distinct product, then diagnose, then recommend.
    assert len(analysis.products) == 2
    assert len(llm.prompts) == 4


def test_run_analysis_clamps_an_out_of_range_score():
    assert run_analysis(routine(), "rougeurs", llm=FakeLLM(score=12)).score == 10
    assert run_analysis(routine(), "rougeurs", llm=FakeLLM(score=-3)).score == 0


def test_run_analysis_prompts_carry_the_routine_the_products_and_the_symptoms():
    llm = FakeLLM()
    run_analysis(routine(), "rougeurs sur les joues", llm=llm)

    research_prompts = llm.prompts[:2]
    assert "Cleanser" in research_prompts[0]
    assert "Retinol" in research_prompts[1]

    diagnose_prompt = llm.prompts[2]
    assert "rougeurs sur les joues" in diagnose_prompt
    assert "Lundi — matin: Cleanser | soir: Retinol" in diagnose_prompt
    assert "niacinamide" in diagnose_prompt

    assert "surdosage d'actifs" in llm.prompts[3]


def test_run_analysis_without_any_product_never_calls_the_model():
    llm = FakeLLM()
    analysis = run_analysis(RoutineVersion(version=2), "rougeurs", llm=llm)

    assert llm.prompts == []
    assert analysis.routine_version == 2
    assert analysis.score == 0
    assert "Aucun produit" in analysis.headline
    assert analysis.products == []
    assert analysis.causes == []
    assert analysis.adjustments == []
    assert "Aucun produit" in analysis.summary


def test_the_profile_reaches_the_reasoning_prompts():
    llm = FakeLLM()
    profile = "Femme, 34 ans, peau mixte, Marseille, grossesse en cours"

    analysis = run_analysis(routine(), "rougeurs", profile, llm=llm)

    assert analysis.profile == profile
    reasoning = llm.prompts[-2:]  # diagnose and recommend, after the product research
    assert all(profile in prompt for prompt in reasoning)


def test_an_empty_profile_is_stated_rather_than_left_blank():
    """A blank block invites the model to invent an age and a climate."""
    llm = FakeLLM()

    run_analysis(routine(), "rougeurs", "   ", llm=llm)

    assert all("Aucune information sur la personne" in prompt for prompt in llm.prompts[-2:])
