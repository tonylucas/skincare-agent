"""Versioning, product extraction and JSON round-trip of the store."""

from datetime import UTC, datetime

from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    Cause,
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
