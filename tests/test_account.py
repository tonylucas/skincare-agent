"""The account's rules (saves, trials, renames, baselines, the export) on the in-memory adapter."""

from skincare.models import (
    DAYS,
    Analysis,
    ChatMessage,
    DayRoutine,
    ProductInfo,
    RoutineItem,
)


def week(**moments: list[str]) -> dict[str, DayRoutine]:
    """Monday filled in (`morning=[...]`, `evening=[...]`), the other days empty."""
    monday = DayRoutine(**{m: [RoutineItem(name=n) for n in names] for m, names in moments.items()})
    return {day: monday if day == "monday" else DayRoutine() for day in DAYS}


def test_save_version_increments_and_skips_identical_content(db):
    assert db.save_routine(week(morning=["Cleanser"])) == 1
    assert db.save_routine(week(morning=["Cleanser"])) is None
    assert db.save_routine(week(morning=["Cleanser"], evening=["Retinol"])) == 2
    assert db.routine().products() == ["Cleanser", "Retinol"]


def test_a_saved_week_reads_back_with_order_and_disabled_tags(db):
    days = week(morning=["Cleanser", "Serum", "SPF"])
    days["monday"].morning[1].active = False
    db.save_routine(days)

    assert db.version(1).days == days
    assert db.version(2) is None


def test_current_is_a_throwaway_v1_before_the_first_save(db):
    assert db.routine().version == 1
    assert db.stored_versions == []


def test_recording_an_analysis_renames_onto_its_version_and_mes_produits(db):
    db.save_routine(week(morning=["gel svr"]))
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        products=[ProductInfo(name="SVR Gel", entered_name="gel svr")],
    )

    db.record_analysis(analysis)

    assert db.latest_analysis(1) == analysis
    assert db.version(1).products() == ["SVR Gel"]
    assert db.owned == {"SVR Gel"}


def test_a_trial_is_compared_with_the_latest_analysis_of_the_routine(db):
    """The routine's own score is the "before"; a trial's comparison is not, until adopted."""
    db.save_routine(week(morning=["X"]))
    lived = Analysis(routine_version=1, symptoms="rougeurs", products=[ProductInfo(name="X")])
    db.record_analysis(lived)
    assert db.review_baseline() == lived

    # V2, a trial compared with V1, then adopted: its comparison scores the routine now.
    db.save_routine(week(morning=["Y"]), trial=True)
    compared = Analysis(kind="review", routine_version=2, baseline_version=1, symptoms="rougeurs")
    db.record_analysis(compared)
    assert db.review_baseline() == lived  # V2 is not the routine yet
    db.adopt_version(2)
    assert db.review_baseline() == compared

    # V3, a routine change never analysed: back to what was observed last.
    db.save_routine(week(morning=["Z"]))
    assert db.review_baseline() == lived


def test_messages_are_kept_per_version_and_the_export_holds_everything(db):
    db.save_routine(week(morning=["X"]))
    db.save_routine(week(morning=["Y"]))
    db.add_messages(
        1,
        [
            ChatMessage(role="user", content="Pourquoi ?"),
            ChatMessage(role="assistant", content="Parce que."),
        ],
    )
    db.write_context("rougeurs", "30 ans")

    assert [m.role for m in db.messages(1)] == ["user", "assistant"]
    assert db.messages(2) == []
    assert [m.content for m in db.messages(1, limit=1)] == ["Parce que."]

    store = db.export()
    assert [v.version for v in store.versions] == [1, 2]
    assert [c.routine_version for c in store.conversations] == [1]
    assert (store.symptoms, store.profile) == ("rougeurs", "30 ans")


def test_a_trial_leaves_the_routine_until_adopted(db):
    db.save_routine(week(morning=["Cleanser", "SPF"]))
    assert db.save_routine(week(morning=["Cleanser", "SPF"]), trial=True) is None
    # Same products in another order: a trial of its own.
    assert db.save_routine(week(morning=["SPF", "Cleanser"]), trial=True) == 2
    assert db.routine().version == 1

    assert db.adopt_version(2)
    assert db.routine().version == 2
    assert db.adopt_version(1)  # back to an older routine
    assert db.routine().version == 1


def test_a_save_abandons_the_trial_left_pending(db):
    db.save_routine(week(morning=["A"]))
    db.save_routine(week(morning=["B"]), trial=True)
    db.record_analysis(Analysis(kind="review", routine_version=2, symptoms="x"))

    # The app closed before adopting or abandoning it: the next trial abandons it.
    assert db.save_routine(week(morning=["C"]), trial=True) == 3
    assert db.version(2) is None
    # A routine change too, and the routine itself stays.
    assert db.save_routine(week(morning=["D"])) == 4
    assert db.version(3) is None
    assert db.version(1) is not None


def test_a_stored_rename_onto_a_name_already_there_leaves_it_once(db):
    db.save_routine(week(morning=["SVR Gel", "gel svr", "Rétinol"]))
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        products=[ProductInfo(name="SVR Gel", entered_name="gel svr")],
    )

    db.record_analysis(analysis)

    assert [i.name for i in db.version(1).days["monday"].morning] == [
        "SVR Gel",
        "Rétinol",
    ]
