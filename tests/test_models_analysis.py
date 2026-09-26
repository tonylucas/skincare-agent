"""Analyses: legacy shapes, computed labels, and what the model is shown."""

import json

from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    Cause,
    CauseReview,
    ProductInfo,
    Store,
)


def test_an_analysis_recorded_before_structured_causes_still_loads():
    """Stored analyses are JSON in the account's blob: no migration, so old shapes load."""
    analysis = Analysis.model_validate(
        {
            "routine_version": 1,
            "symptoms": "rougeurs",
            "causes": ["surdosage de rétinol"],
            "adjustments": [
                {
                    "target": "Lundi soir",
                    "change": "espacer",
                    "reason": "irritation",
                    "priority": "Haute",
                },
                {"target": "Matin", "change": "ajouter", "reason": "r", "priority": "urgente"},
            ],
        }
    )

    assert analysis.causes == [Cause(label="surdosage de rétinol", likelihood="possible")]
    assert [(a.when, a.priority) for a in analysis.adjustments] == [
        ("Lundi soir", "haute"),
        ("Matin", "moyenne"),
    ]


def test_the_moment_of_an_adjustment_reads_as_a_sentence():
    def when(days, moment):
        return Adjustment(days=days, moment=moment, change="c", reason="r").when

    assert when([], "evening") == "Tous les soirs"
    assert when([], "morning") == "Tous les matins"
    assert when([], "both") == "Toute la semaine"
    assert when(["tuesday"], "evening") == "Mardi soir"
    assert when(["thursday", "monday"], "morning") == "Lundi et jeudi matin"
    assert (
        when(["monday", "wednesday", "friday"], "both")
        == "Lundi, mercredi et vendredi matin et soir"
    )
    assert when(list(DAYS), "evening") == "Tous les soirs"


def test_the_model_never_sees_the_fields_the_code_fills():
    assert "target" not in Adjustment.model_json_schema()["properties"]
    assert "entered_name" not in ProductInfo.model_json_schema()["properties"]


def test_labels_are_serialized_for_the_front():
    analysis = Analysis(
        routine_version=1,
        symptoms="s",
        score=6,
        headline="h",
        products=[ProductInfo(name="X")],
        cause_reviews=[CauseReview(label="l", status="partielle")],
        adjustments=[Adjustment(days=["tuesday"], moment="evening", change="c", reason="r")],
    )
    dumped = analysis.model_dump()

    assert dumped["level"] == "À ajuster"
    assert dumped["cause_reviews"][0]["status_label"] == "En partie"
    assert dumped["adjustments"][0]["when"] == "Mardi soir"


def test_the_level_follows_the_score_and_is_absent_without_a_verdict():
    def level(**fields):
        return Analysis(routine_version=1, symptoms="s", **fields).level

    products = [ProductInfo(name="X")]
    assert level(score=4, headline="h", products=products) == "À revoir"
    assert level(score=5, headline="h", products=products) == "À ajuster"
    assert level(score=8, headline="h", products=products) == "Saine"
    assert level(score=0, headline="h", products=products) == "À revoir"
    assert level(score=9, headline="h") is None  # nothing analysed
    assert level(score=0, products=products) is None  # recorded before the score


def test_a_blob_holding_the_computed_labels_still_loads_and_round_trips():
    analysis = Analysis(
        routine_version=1,
        symptoms="s",
        score=9,
        headline="h",
        products=[ProductInfo(name="X")],
        cause_reviews=[CauseReview(label="l", status="corrigée")],
        adjustments=[Adjustment(change="c", reason="r")],
    )
    blob = analysis.model_dump_json()
    assert '"level"' in blob and '"status_label"' in blob and '"when"' in blob

    assert Analysis.model_validate_json(blob) == analysis
    store = Store(analyses=[analysis])
    assert Store.model_validate_json(store.model_dump_json()) == store


def test_the_model_never_sees_the_computed_labels():
    """Assert on what langchain actually sends, for both routes get_llm() can take."""
    from langchain_core.utils.function_calling import convert_to_openai_tool
    from openai.lib._parsing._completions import type_to_response_format_param

    from skincare.agent import Recommendation, Review

    for schema in (Recommendation, Review, Analysis):
        for sent in (convert_to_openai_tool(schema), type_to_response_format_param(schema)):
            text = json.dumps(sent)
            assert '"when"' not in text
            assert '"level"' not in text
            assert '"status_label"' not in text
