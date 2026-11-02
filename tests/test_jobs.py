"""The rules a start and a resume share, tested once on jobs directly: no HTTP, and no
run, since each case is refused before one is planned."""

import pytest
from test_api import seed

from skincare import jobs
from skincare.account import Refused
from skincare.models import PendingProduct


@pytest.fixture(autouse=True)
def open_service(monkeypatch):
    monkeypatch.setenv("SKINCARE_PAUSED", "")  # empty, not absent: see tracing_off


def paused_on(db, kind: str, name: str) -> str:
    """A job of `kind` paused on the product `name`, as a run leaves it."""
    job = db.start_job(kind, db.routine().version)
    db.pause_job(job.id, [PendingProduct(name=name, category="ambigu")])
    return job.id


def never(*run):
    raise AssertionError("a refused analysis must not be planned")


def refusal(call) -> Refused:
    with pytest.raises(Refused) as refused:
        call()
    return refused.value


def test_the_kill_switch_stops_a_start_and_a_resume(db, monkeypatch):
    seed(db, "Nivea")
    job_id = paused_on(db, "symptoms", "Nivea")
    monkeypatch.setenv("SKINCARE_PAUSED", "1")

    assert refusal(lambda: jobs.start(db, "symptoms", None, None, None, never)).status == 503
    resume = lambda: jobs.resume(db, job_id, {"Nivea": "Nivea Creme"}, None, never)
    assert refusal(resume).status == 503
    assert db.used["analyses"] == 0


def test_a_routine_left_empty_is_refused_before_any_job_or_credit(db):
    seed(db)
    assert (
        refusal(lambda: jobs.start(db, "symptoms", None, None, None, never)).message == jobs.EMPTY
    )
    assert db.jobs == [] and db.used["analyses"] == 0

    seed(db, "Nivea")
    job_id = paused_on(db, "symptoms", "Nivea")
    resume = lambda: jobs.resume(db, job_id, {"Nivea": None}, None, never)
    assert refusal(resume).message == jobs.EMPTY
    assert db.job(job_id).status == "paused"


def test_a_review_needs_a_symptoms_analysis_to_start_or_resume(db):
    seed(db, "Nivea")
    job_id = paused_on(db, "review", "Nivea")

    resume = lambda: jobs.resume(db, job_id, {"Nivea": "Nivea Creme"}, None, never)
    assert refusal(resume).status == 422
    assert db.job(job_id).status == "paused"
    db.abandon_jobs()
    assert refusal(lambda: jobs.start(db, "review", None, None, None, never)).status == 422
