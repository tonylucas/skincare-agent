"""The rules a start and a resume share, tested once on jobs directly: no HTTP, and no
run, since each case is refused before one is planned."""

import pytest
from test_api import seed, week

from skincare import jobs
from skincare.account import Refused
from skincare.agent import MAX_PRODUCTS
from skincare.models import DAYS, Analysis, DayRoutine, PendingProduct, RoutineItem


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
        refusal(lambda: jobs.start(db, "symptoms", None, None, None, never)).code == "routine_empty"
    )
    assert db.jobs == [] and db.used["analyses"] == 0

    seed(db, "Nivea")
    job_id = paused_on(db, "symptoms", "Nivea")
    resume = lambda: jobs.resume(db, job_id, {"Nivea": None}, None, never)
    assert refusal(resume).code == "routine_empty"
    assert db.job(job_id).status == "paused"


def test_a_review_needs_a_symptoms_analysis_to_start_or_resume(db):
    seed(db, "Nivea")
    job_id = paused_on(db, "review", "Nivea")

    resume = lambda: jobs.resume(db, job_id, {"Nivea": "Nivea Creme"}, None, never)
    assert refusal(resume).status == 422
    assert db.job(job_id).status == "paused"
    db.abandon_jobs()
    assert refusal(lambda: jobs.start(db, "review", None, None, None, never)).status == 422


def test_a_symptoms_analysis_with_nothing_observed_is_refused_before_any_job_or_credit(db):
    seed(db, "Nivea")
    db.write_context("  ", "peau mixte", [])
    start = lambda: jobs.start(db, "symptoms", None, None, None, never)
    assert refusal(start).code == "symptoms_required"
    assert db.jobs == [] and db.used["analyses"] == 0

    job_id = paused_on(db, "symptoms", "Nivea")
    resume = lambda: jobs.resume(db, job_id, {"Nivea": "Nivea Creme"}, None, never)
    assert refusal(resume).code == "symptoms_required"
    assert db.job(job_id).status == "paused"

    db.write_context("", "", ["redness"])  # a chip alone is enough
    planned = []
    jobs.resume(db, job_id, {"Nivea": "Nivea Creme"}, None, lambda *run: planned.append(run))
    assert planned


def test_a_routine_past_the_ceiling_is_refused_not_cut(db):
    names = [f"Produit {i}" for i in range(MAX_PRODUCTS + 1)]
    db.write_context("rougeurs", "")
    db.save_routine({day: DayRoutine(morning=[RoutineItem(name=n) for n in names]) for day in DAYS})
    assert refusal(lambda: jobs.start(db, "symptoms", None, None, None, never)).code == (
        "analysis_too_many_products"
    )
    assert db.jobs == [] and db.used["analyses"] == 0

    # A resume that removes the one too many goes through the check.
    job_id = paused_on(db, "symptoms", names[0])
    planned = []
    jobs.resume(db, job_id, {names[0]: None}, None, lambda *run: planned.append(run))
    assert planned


def test_a_review_of_the_routine_already_analysed_is_refused(db):
    seed(db, "Nivea")
    db.record_analysis(Analysis(routine_version=db.routine().version, symptoms="rougeurs"))
    start = lambda version: jobs.start(db, "review", version, db.latest_analysis_id(), None, never)
    assert refusal(lambda: start(None)).code == "routine_unchanged"

    # A trial with the same week under another number: identical all the same.
    same = db.insert_version(week("Nivea"), True)
    assert refusal(lambda: start(same)).code == "routine_unchanged"
    assert db.jobs == [] and db.used["analyses"] == 0


def test_a_resume_that_brings_a_trial_back_to_the_blamed_routine_is_refused(db):
    seed(db, "Nivea")
    db.record_analysis(Analysis(routine_version=db.routine().version, symptoms="rougeurs"))
    trial = db.insert_version(week("Nivea", "creme truc"), True)
    job = db.start_job("review", trial)
    db.pause_job(job.id, [PendingProduct(name="creme truc", category="introuvable")])

    for answer in (None, "Nivea"):  # removed, or the same product typed two ways
        resume = lambda answer=answer: jobs.resume(db, job.id, {"creme truc": answer}, None, never)
        assert refusal(resume).code == "routine_unchanged"
        assert db.job(job.id).status == "paused"
