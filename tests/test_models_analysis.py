"""Analyses: computed labels, and what the model is shown."""

import json

from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    CauseReview,
    ProductInfo,
)


def test_an_unknown_priority_from_the_model_falls_back_to_medium():
    def priority(value):
        return Adjustment(change="c", reason="r", priority=value).priority

    assert (priority("Haute"), priority("urgente")) == ("haute", "moyenne")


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


def test_a_dump_holding_the_computed_labels_still_loads_and_round_trips():
    analysis = Analysis(
        routine_version=1,
        symptoms="s",
        score=9,
        headline="h",
        products=[ProductInfo(name="X")],
        cause_reviews=[CauseReview(label="l", status="corrigée")],
        adjustments=[Adjustment(change="c", reason="r")],
    )
    dump = analysis.model_dump_json()
    assert '"level"' in dump and '"status_label"' in dump and '"when"' in dump

    assert Analysis.model_validate_json(dump) == analysis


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
            assert '"verdict"' not in text
            # Filled by the code: only Analysis, which the model never answers, has it.
            assert schema is Analysis or '"before_score"' not in text


def test_a_trial_s_verdict_is_its_score_against_the_routine_s():
    def verdict(score, before, kind="review"):
        products = [ProductInfo(name="X")]
        return Analysis(
            kind=kind,
            routine_version=2,
            symptoms="",
            score=score,
            products=products,
            before_score=before,
        ).verdict

    assert (verdict(7, 6), verdict(6, 6), verdict(5, 6)) == ("Mieux", "Pas mieux", "Moins bien")
    # No comparison: a symptoms analysis, or a review stored before the before score.
    assert verdict(7, 6, kind="symptoms") is None and verdict(7, None) is None
