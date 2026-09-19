"""Agent runs end to end on a fake chat model: no network, no Azure credentials."""

from skincare.agent import Diagnosis, Recommendation, run_analysis
from skincare.models import Adjustment, DayRoutine, ProductInfo, RoutineVersion


class FakeStructuredModel:
    """What .with_structured_output(Model) returns: .invoke(prompt) -> Model instance."""

    def __init__(self, schema, prompts):
        self.schema = schema
        self.prompts = prompts

    def invoke(self, prompt):
        self.prompts.append(prompt)
        if self.schema is ProductInfo:
            return ProductInfo(name="renseigne", key_ingredients=["niacinamide"], notes="ok")
        if self.schema is Diagnosis:
            return Diagnosis(causes=["surdosage d'actifs"])
        return Recommendation(
            summary="Espace le rétinol.",
            adjustments=[Adjustment(target="Lundi soir", change="espacer", reason="irritation")],
        )


class FakeLLM:
    def __init__(self):
        self.prompts: list[str] = []

    def with_structured_output(self, schema):
        return FakeStructuredModel(schema, self.prompts)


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
    assert analysis.summary == "Espace le rétinol."
    assert analysis.causes == ["surdosage d'actifs"]
    assert [a.target for a in analysis.adjustments] == ["Lundi soir"]
    # One research call per distinct product, then diagnose, then recommend.
    assert len(analysis.products) == 2
    assert len(llm.prompts) == 4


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
    assert analysis.products == []
    assert analysis.causes == []
    assert analysis.adjustments == []
    assert "Aucun produit" in analysis.summary
