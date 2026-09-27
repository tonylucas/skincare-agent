"""The Supabase adapter's mapping: models to rows and back, without a database."""

from skincare import supa
from skincare.models import (
    DAYS,
    Adjustment,
    Analysis,
    CauseReview,
    DayRoutine,
    ProductInfo,
    RoutineItem,
)


def test_a_week_round_trips_through_its_rows_with_order_and_disabled_tags():
    monday = DayRoutine(morning=[RoutineItem(name=n) for n in ("Cleanser", "Serum", "SPF")])
    monday.morning[1].active = False
    days = {day: monday if day == "monday" else DayRoutine() for day in DAYS}
    # PostgREST returns the nested items in no particular order.
    row = {
        "number": 3,
        "created_at": "2026-09-27T10:00:00Z",
        "routine_items": supa.items_of(days)[::-1],
    }

    version = supa.version_of(row)

    assert (version.version, version.adopted_at, version.days) == (3, None, days)


def test_an_analysis_round_trips_with_its_computed_labels():
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        score=6,
        headline="À espacer",
        products=[ProductInfo(name="SVR Gel", entered_name="gel svr")],
        cause_reviews=[CauseReview(label="Rétinol", status="partielle")],
        adjustments=[Adjustment(days=["tuesday"], moment="evening", change="c", reason="r")],
    )

    row = supa.analysis_row(analysis)

    # Labels are stored with the data: the front reads them.
    assert row["level"] == "À ajuster"
    assert row["result"]["adjustments"][0]["when"] == "Mardi soir"
    assert row["result"]["cause_reviews"][0]["status_label"] == "En partie"
    assert "products" not in row and "score" not in row["result"]
    assert supa.analysis_of({**row, "id": "x", "user_id": "u"}) == analysis
