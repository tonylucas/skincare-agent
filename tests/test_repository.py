"""Rows in, models out: versions, analyses, messages and the export, on the fake tables."""

from skincare import repository
from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    CauseReview,
    DayRoutine,
    ProductInfo,
    RoutineItem,
)


def week(**moments: list[str]) -> dict[str, DayRoutine]:
    """Monday filled in (`morning=[...]`, `evening=[...]`), the other days empty."""
    monday = DayRoutine(**{m: [RoutineItem(name=n) for n in names] for m, names in moments.items()})
    return {day: monday if day == "monday" else DayRoutine() for day in DAYS}


def test_save_version_increments_and_skips_identical_content(db):
    assert repository.save_version(db, week(morning=["Cleanser"])) == 1
    assert repository.save_version(db, week(morning=["Cleanser"])) is None
    assert repository.save_version(db, week(morning=["Cleanser"], evening=["Retinol"])) == 2
    assert repository.current_version(db).products() == ["Cleanser", "Retinol"]


def test_a_week_round_trips_through_its_rows_with_order_and_disabled_tags(db):
    days = week(morning=["Cleanser", "Serum", "SPF"])
    days["monday"].morning[1].active = False
    repository.save_version(db, days)

    assert repository.get_version(db, 1).days == days
    assert repository.get_version(db, 2) is None


def test_current_is_a_throwaway_v1_before_the_first_save(db):
    assert repository.current_version(db).version == 1
    assert db.version_rows == []


def test_an_analysis_round_trips_with_its_computed_labels(db):
    repository.save_version(db, week(morning=["gel svr"]))
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        score=6,
        headline="À espacer",
        products=[ProductInfo(name="SVR Gel", entered_name="gel svr")],
        cause_reviews=[CauseReview(label="Rétinol", status="partielle")],
        adjustments=[Adjustment(days=["tuesday"], moment="evening", change="c", reason="r")],
    )

    repository.record_analysis(db, analysis)
    row = db.analysis_rows[0]

    # Labels are stored with the data: the front reads them.
    assert row["level"] == "À ajuster"
    assert row["result"]["adjustments"][0]["when"] == "Mardi soir"
    assert row["result"]["cause_reviews"][0]["status_label"] == "En partie"
    assert "products" not in row and "score" not in row["result"]
    assert repository.analysis_of(row) == analysis
    # The rename lands on the version the analysis ran on, and on Mes produits.
    assert repository.get_version(db, 1).products() == ["SVR Gel"]
    assert db.owned == {"SVR Gel"}


def test_a_review_is_never_the_baseline_of_another_review(db):
    """Judging a plan against a plan loses the only thing that was ever observed."""
    repository.save_version(db, week(morning=["X"]))
    lived = Analysis(routine_version=1, symptoms="rougeurs", products=[ProductInfo(name="X")])
    plan = Analysis(kind="review", routine_version=1, baseline_version=1, symptoms="rougeurs")
    repository.record_analysis(db, lived)
    repository.record_analysis(db, plan)

    assert repository.last_symptom_analysis(db) == lived
    assert repository.latest_analysis_for(db, 1) == plan


def test_messages_are_kept_per_version_and_the_export_holds_everything(db):
    repository.save_version(db, week(morning=["X"]))
    repository.save_version(db, week(morning=["Y"]))
    repository.add_exchange(db, 1, "Pourquoi ?", "Parce que.")
    db.write_profile("rougeurs", "30 ans")

    assert [m.role for m in repository.messages_for(db, 1)] == ["user", "assistant"]
    assert repository.messages_for(db, 2) == []
    assert [m.content for m in repository.messages_for(db, 1, limit=1)] == ["Parce que."]

    store = repository.export(db)
    assert [v.version for v in store.versions] == [1, 2]
    assert [c.routine_version for c in store.conversations] == [1]
    assert (store.symptoms, store.profile) == ("rougeurs", "30 ans")


def test_a_trial_leaves_the_routine_until_adopted(db):
    repository.save_version(db, week(morning=["Cleanser", "SPF"]))
    assert repository.save_version(db, week(morning=["Cleanser", "SPF"]), trial=True) is None
    # Same products in another order: a trial of its own.
    assert repository.save_version(db, week(morning=["SPF", "Cleanser"]), trial=True) == 2
    assert repository.current_version(db).version == 1

    assert db.adopt_version(2)
    assert repository.current_version(db).version == 2
    assert db.adopt_version(1)  # back to an older routine
    assert repository.current_version(db).version == 1


def test_editing_a_trial_replaces_it_unless_it_was_evaluated(db):
    repository.save_version(db, week(morning=["A"]))
    repository.save_version(db, week(morning=["B"]), trial=True)

    assert repository.save_version(db, week(morning=["B"]), trial=True, replaces=2) == 2
    assert repository.save_version(db, week(morning=["C"]), trial=True, replaces=2) == 3
    assert repository.get_version(db, 2) is None  # deleted, and 3 keeps its number

    repository.record_analysis(db, Analysis(kind="review", routine_version=3, symptoms="x"))
    assert repository.save_version(db, week(morning=["D"]), trial=True, replaces=3) == 4
    assert repository.get_version(db, 3) is not None


def test_a_stored_rename_onto_a_name_already_there_leaves_it_once(db):
    repository.save_version(db, week(morning=["SVR Gel", "gel svr", "Rétinol"]))
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        products=[ProductInfo(name="SVR Gel", entered_name="gel svr")],
    )

    repository.record_analysis(db, analysis)

    assert [i.name for i in repository.get_version(db, 1).days["monday"].morning] == [
        "SVR Gel",
        "Rétinol",
    ]
