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


def test_a_week_is_written_as_ordered_tag_rows_with_disabled_ones_kept():
    monday = DayRoutine(morning=[RoutineItem(name=n) for n in ("Cleanser", "Serum", "SPF")])
    monday.morning[1].active = False
    days = {day: monday if day == "monday" else DayRoutine() for day in DAYS}

    assert supa.items_of(days) == [
        {"day": "monday", "moment": "morning", "position": i, "name": n, "active": n != "Serum"}
        for i, n in enumerate(("Cleanser", "Serum", "SPF"))
    ]


def test_an_analysis_round_trips_with_its_computed_labels():
    analysis = Analysis(
        routine_version=1,
        symptoms="rougeurs",
        score=6,
        score_reason="Deux couches le matin entretiennent la brillance.",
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
    # What the `analysis_results` view returns: the columns and `result` side by side.
    flat = {key: value for key, value in row.items() if key != "result"} | row["result"]
    assert Analysis.model_validate({**flat, "id": "x", "user_id": "u"}) == analysis


def test_jobs_closed_at_startup_each_give_their_credit_back(monkeypatch):
    refunded = []

    class Query:
        data = ({"id": "a"}, {"id": "b"})

        def __getattr__(self, name):  # table, update, eq: the chain returns itself
            return lambda *args: self

        def execute(self):
            return self

        def rpc(self, name, params):
            refunded.append(params["p_job_id"])
            if params["p_job_id"] == "a":
                raise RuntimeError("refund lost")
            return self

    monkeypatch.setattr(supa, "_writer", Query)
    supa.interrupt_running_jobs("interrupted")

    # The first refund failing does not keep the second from running.
    assert refunded == ["a", "b"]
