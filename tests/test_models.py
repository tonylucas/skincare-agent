"""Versioning, product extraction and JSON round-trip of the store."""

from datetime import UTC, datetime

from skincare.models import DAYS, Analysis, DayRoutine, ProductInfo, RoutineVersion, Store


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

    assert store.get_version(2).days["monday"].morning == "Retinol"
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
