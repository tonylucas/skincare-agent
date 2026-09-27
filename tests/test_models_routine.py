"""The weekly routine: product extraction, text for the agent, renames."""

from skincare.models import DAYS, DayRoutine, RoutineItem, RoutineVersion


def tags(*names: str) -> list[RoutineItem]:
    return [RoutineItem(name=name) for name in names]


def week(**days: DayRoutine) -> dict[str, DayRoutine]:
    """A full week, with the given days filled in."""
    return {day: days.get(day, DayRoutine()) for day in DAYS}


def test_products_dedupes_across_days_and_moments():
    version = RoutineVersion(
        version=1,
        days=week(
            monday=DayRoutine(morning=tags("Cleanser", "SPF 50"), evening=tags("Retinol")),
            tuesday=DayRoutine(morning=tags("Cleanser"), evening=tags("Retinol")),
        ),
    )
    assert version.products() == ["Cleanser", "SPF 50", "Retinol"]


def test_products_is_empty_when_nothing_is_filled_in():
    assert RoutineVersion(version=1).products() == []


def test_as_text_lists_the_seven_days_with_french_labels_and_fallback():
    text = RoutineVersion(
        version=1, days=week(monday=DayRoutine(morning=tags("Cleanser")))
    ).as_text()
    lines = text.splitlines()
    assert len(lines) == 7
    assert lines[0] == "Lundi — matin: Cleanser | soir: rien"
    assert lines[6].startswith("Dimanche — matin: rien")


def test_a_disabled_tag_stays_in_the_routine_but_is_not_used():
    version = RoutineVersion(
        version=1,
        days={
            "monday": DayRoutine(
                morning=[RoutineItem(name="Cleanser"), RoutineItem(name="Retinol", active=False)]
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
            "monday": DayRoutine(morning=tags("gel moussant svr")),
            "friday": DayRoutine(evening=[RoutineItem(name="gel moussant svr", active=False)]),
        },
    )

    assert version.rename("gel moussant svr", "SVR Sebiaclear Gel Moussant") is True
    assert version.rename("inconnu", "autre") is False
    assert version.version == 2
    assert version.products() == ["SVR Sebiaclear Gel Moussant"]
    assert version.days["friday"].items("evening")[0].name == "SVR Sebiaclear Gel Moussant"


def test_renaming_onto_a_name_already_in_the_moment_merges_them():
    """The same product typed two ways ends up once: the front keys each row on its name."""
    version = RoutineVersion(
        version=5,
        days={
            "monday": DayRoutine(
                morning=tags("tolederm uriage yeux", "uriage tolederm yeux"),
                evening=tags("uriage tolederm yeux"),
            )
        },
    )

    assert version.rename("uriage tolederm yeux", "tolederm uriage yeux") is True
    assert [i.name for i in version.days["monday"].morning] == ["tolederm uriage yeux"]
    assert [i.name for i in version.days["monday"].evening] == ["tolederm uriage yeux"]
