"""Versioning, product extraction and JSON round-trip of the store."""

import json
from datetime import UTC, datetime

from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    Cause,
    CauseReview,
    DayRoutine,
    ProductInfo,
    RoutineItem,
    RoutineVersion,
    Store,
)


def week(**days: DayRoutine) -> dict[str, DayRoutine]:
    """A full week, with the given days filled in."""
    return {day: days.get(day, DayRoutine()) for day in DAYS}


def test_products_dedupes_and_strips_bullets_and_blank_lines():
    version = RoutineVersion(
        version=1,
        days=week(
            monday=DayRoutine(morning="- Cleanser\n\n  • SPF 50  \n", evening="Retinol"),
            tuesday=DayRoutine(morning="Cleanser", evening="\t- Retinol\n-\n"),
        ),
    )
    assert version.products() == ["Cleanser", "SPF 50", "Retinol"]


def test_products_is_empty_when_nothing_is_filled_in():
    assert RoutineVersion(version=1).products() == []
    assert (
        RoutineVersion(version=1, days=week(monday=DayRoutine(morning="  \n-\n"))).products() == []
    )


def test_as_text_lists_the_seven_days_with_french_labels_and_fallback():
    text = RoutineVersion(version=1, days=week(monday=DayRoutine(morning=" Cleanser "))).as_text()
    lines = text.splitlines()
    assert len(lines) == 7
    assert lines[0] == "Lundi — matin: Cleanser | soir: rien"
    assert lines[6].startswith("Dimanche — matin: rien")


def test_save_version_increments_and_skips_identical_content():
    store = Store()
    first = store.save_version(week(monday=DayRoutine(morning="Cleanser")))
    assert first is not None and first.version == 1

    assert store.save_version(week(monday=DayRoutine(morning="Cleanser"))) is None
    assert len(store.versions) == 1

    second = store.save_version(week(monday=DayRoutine(morning="Cleanser", evening="Retinol")))
    assert second is not None and second.version == 2
    assert store.current() is second


def test_current_does_not_persist_a_version_before_the_first_save():
    store = Store()
    assert store.current().version == 1
    assert store.versions == []

    first = store.save_version(week(monday=DayRoutine(morning="Cleanser")))
    assert first is not None and first.version == 1
    assert len(store.versions) == 1


def test_get_version_and_analyses_for_select_by_version_number():
    store = Store()
    store.save_version(week(monday=DayRoutine(morning="Cleanser")))
    store.save_version(week(monday=DayRoutine(morning="Retinol")))
    store.analyses = [
        Analysis(routine_version=1, symptoms="rougeurs"),
        Analysis(routine_version=2, symptoms="tiraillements"),
        Analysis(routine_version=1, symptoms="desquamation"),
    ]

    assert store.get_version(2).days["monday"].active_names("morning") == ["Retinol"]
    assert store.get_version(3) is None
    assert [a.symptoms for a in store.analyses_for(1)] == ["rougeurs", "desquamation"]
    assert store.analyses_for(9) == []


def test_store_json_round_trip_preserves_datetimes_and_nested_models():
    created = datetime(2026, 1, 2, 3, 4, 5, tzinfo=UTC)
    store = Store(
        versions=[
            RoutineVersion(
                version=1,
                created_at=created,
                days=week(monday=DayRoutine(morning="Cleanser", evening="Retinol")),
            )
        ],
        analyses=[
            Analysis(
                routine_version=1,
                created_at=created,
                symptoms="rougeurs",
                summary="trop d'actifs",
                products=[ProductInfo(name="Retinol", key_ingredients=["retinal"])],
                causes=["surdosage"],
            )
        ],
        symptoms="rougeurs",
    )

    restored = Store.model_validate_json(store.model_dump_json())

    assert restored == store
    assert restored.versions[0].created_at == created
    assert restored.analyses[0].created_at.tzinfo is not None
    assert restored.versions[0].products() == ["Cleanser", "Retinol"]
    assert restored.analyses[0].products[0].key_ingredients == ["retinal"]


def test_a_legacy_text_routine_still_loads_as_tags():
    """Routines saved before tags existed hold one product per line."""
    version = RoutineVersion.model_validate(
        {"version": 1, "days": {"monday": {"morning": "Cleanser\n- Retinol\n\n", "evening": ""}}}
    )

    assert version.days["monday"].active_names("morning") == ["Cleanser", "Retinol"]
    assert version.days["monday"].items("evening") == []


def test_a_disabled_tag_stays_in_the_routine_but_is_not_used():
    version = RoutineVersion(
        version=1,
        days={
            "monday": DayRoutine(
                morning=[
                    RoutineItem(name="Cleanser"),
                    RoutineItem(name="Retinol", active=False),
                ]
            )
        },
    )

    assert version.products() == ["Cleanser"]
    assert "Retinol" not in version.as_text()
    assert [i.name for i in version.days["monday"].items("morning")] == ["Cleanser", "Retinol"]


def test_renaming_a_product_touches_every_day_without_creating_a_version():
    version = RoutineVersion(
        version=2,
        days={
            "monday": DayRoutine(morning=[RoutineItem(name="gel moussant svr")]),
            "friday": DayRoutine(evening=[RoutineItem(name="gel moussant svr", active=False)]),
        },
    )

    assert version.rename("gel moussant svr", "SVR Sebiaclear Gel Moussant") is True
    assert version.rename("inconnu", "autre") is False
    assert version.version == 2
    assert version.products() == ["SVR Sebiaclear Gel Moussant"]
    assert version.days["friday"].items("evening")[0].name == "SVR Sebiaclear Gel Moussant"


def test_a_review_is_never_the_baseline_of_another_review():
    """Judging a plan against a plan loses the only thing that was ever observed."""
    store = Store()
    lived = Analysis(routine_version=1, symptoms="rougeurs", products=[ProductInfo(name="X")])
    plan = Analysis(
        kind="review",
        routine_version=3,
        baseline_version=1,
        symptoms="rougeurs",
        products=[ProductInfo(name="X")],
    )
    store.analyses += [lived, plan]

    assert store.last_symptom_analysis() is lived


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
