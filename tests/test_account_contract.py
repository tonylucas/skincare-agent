"""The contract of `Account`'s storage methods, run against both adapters.

Every other test uses `FakeDatabase`, which copies by hand the rules the database
enforces (the one-running-job index, the guards on a job's status, the quota order, the
refunds, what a saved version or a rename writes). Run on both, these tests are what
keeps that copy true: a rule changed on one side fails here.

The Supabase side needs the local stack (`supabase start`) and runs with `make test-db`;
`make test` runs the fake side only (the `db` marker is deselected by default).
"""

from __future__ import annotations

import subprocess
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from conftest import FakeDatabase
from postgrest.exceptions import APIError

from skincare import supa
from skincare.models import DAYS, Analysis, DayRoutine, PendingProduct, RoutineItem


@pytest.fixture(params=["fake", pytest.param("supabase", marks=pytest.mark.db)])
def account(request):
    if request.param == "fake":
        yield FakeDatabase()
    else:
        yield from local_account(request.getfixturevalue("monkeypatch"))


def local_account(monkeypatch):
    """A fresh account on the local stack, deleted afterwards with all its rows."""
    status = subprocess.run(
        ["supabase", "status", "-o", "env"], capture_output=True, text=True, check=True
    ).stdout
    env = {
        name: value.strip('"')
        for name, _, value in (line.partition("=") for line in status.splitlines())
    }
    monkeypatch.setenv("SUPABASE_URL", env["API_URL"])
    monkeypatch.setenv("SUPABASE_PUBLISHABLE_KEY", env["PUBLISHABLE_KEY"])
    monkeypatch.setenv("SUPABASE_SECRET_KEY", env["SECRET_KEY"])
    monkeypatch.setattr(supa, "_secret", None)
    admin = supa._writer()
    # Each run books analyses, and the service-wide counter outlives the deleted
    # accounts: reset, or the local ceiling ends up refusing every test.
    admin.table("quota_usage_global").delete().eq(
        "day", datetime.now(UTC).date().isoformat()
    ).execute()
    email, password = f"contract-{uuid.uuid4()}@test.local", str(uuid.uuid4())
    user = admin.auth.admin.create_user(
        {"email": email, "password": password, "email_confirm": True}
    ).user
    try:
        session = (
            supa._client()
            .auth.sign_in_with_password({"email": email, "password": password})
            .session
        )
        yield supa.from_access_token(session.access_token)
    finally:
        admin.auth.admin.delete_user(user.id)


# A constraint broken: the fake's copy asserts, the database answers an API error.
REFUSED = (AssertionError, APIError)


def grant_credits(account, count: int) -> None:
    """Credits are granted by hand (a support gesture): no `Account` method for it."""
    if isinstance(account, FakeDatabase):
        account.granted["analyses"] += count
    else:
        supa._writer().table("quota_credits").upsert(
            {"user_id": account.user_id, "kind": "analyses", "remaining": count}
        ).execute()


def fill_the_service(account, full: bool) -> None:
    """The service-wide daily ceiling reached, or not: shared by every account."""
    if isinstance(account, FakeDatabase):
        account.service_exhausted = full
        return
    writer, today = supa._writer(), datetime.now(UTC).date().isoformat()
    writer.table("quota_usage_global").delete().eq("day", today).execute()
    if full:
        limit = writer.table("quota_limits").select("global").eq("kind", "analyses")
        ceiling = limit.execute().data[0]["global"]
        writer.table("quota_usage_global").insert({"day": today, "analyses": ceiling}).execute()


def week(*names: str, evening: tuple[str, ...] = ()) -> dict[str, DayRoutine]:
    monday = DayRoutine(
        morning=[RoutineItem(name=n) for n in names],
        evening=[RoutineItem(name=n) for n in evening],
    )
    return {day: monday if day == "monday" else DayRoutine() for day in DAYS}


def spend_the_day(account, kind: str = "analyses") -> None:
    for _ in range(account.limits()[kind]):
        assert account.consume(kind) == "ok"
    assert account.consume(kind) == "user"


def booked_and_failed(account) -> str:
    """A job that booked its unit, then failed: what a refund applies to."""
    job = account.start_job("symptoms", 1)
    assert account.consume("analyses") == "ok"
    account.fail_job(job.id, "panne")
    return job.id


def running(account) -> str:
    account.insert_version(week("Nivea"), trial=False)
    return account.start_job("symptoms", 1).id


# -- jobs ------------------------------------------------------------------------------


def test_a_job_fails_with_its_refusal_and_shows_when_its_credit_went_back(account):
    account.insert_version(week("Nivea"), trial=False)
    job = account.start_job("symptoms", 1)
    assert account.consume("analyses") == "ok"

    account.fail_job(job.id, "Tu décris un grain de beauté qui change.", "medical_sign")
    account.refund(job.id)

    failed = account.job(job.id)
    assert (failed.status, failed.refusal) == ("failed", "medical_sign")
    assert failed.refunded_at is not None


def test_a_job_refused_as_off_topic_keeps_its_refusal(account):
    account.insert_version(week("Nivea"), trial=False)
    job = account.start_job("symptoms", 1)

    account.fail_job(job.id, "Ce que tu as décrit ne parle pas de ta peau.", "off_topic")

    failed = account.job(job.id)
    assert (failed.status, failed.refusal, failed.refunded_at) == ("failed", "off_topic", None)


def test_an_account_holds_one_running_or_paused_job(account):
    job_id = running(account)
    assert account.start_job("symptoms", 1) is None

    account.pause_job(job_id, [PendingProduct(name="Nivea", category="ambigu")])
    assert account.start_job("symptoms", 1) is None

    account.abandon_jobs(job_id)
    assert account.start_job("review", 1) is not None


def test_a_job_ends_once_and_only_while_running(account):
    job_id = running(account)
    account.progress_job(job_id, {"stage": 1, "products_done": 1, "products_total": 2})
    assert account.job(job_id).stage == 1

    account.fail_job(job_id, "panne")
    account.finish_job(job_id, str(uuid.uuid4()))  # late: the job is already closed
    account.progress_job(job_id, {"stage": 2})
    account.pause_job(job_id, [PendingProduct(name="Nivea", category="ambigu")])

    job = account.job(job_id)
    assert (job.status, job.error, job.analysis_id, job.stage) == ("failed", "panne", None, 1)
    assert job.finished_at is not None


def test_a_resume_takes_a_paused_job_only_and_restarts_its_progress(account):
    job_id = running(account)
    assert account.job(job_id).renames_left == 2
    assert account.resume_job(job_id, 1) is None

    account.progress_job(job_id, {"stage": 1, "products_done": 1, "products_total": 2})
    account.pause_job(job_id, [PendingProduct(name="Nivea", category="ambigu")])
    paused = account.job(job_id)
    assert paused.status == "paused"
    assert [p.name for p in paused.pending_products] == ["Nivea"]

    resumed = account.resume_job(job_id, 1)
    assert (resumed.status, resumed.stage, resumed.products_done) == ("running", 0, 0)
    assert resumed.renames_left == 1
    assert resumed.pending_products == []
    assert resumed.started_at >= paused.started_at
    assert account.resume_job(job_id, 0) is None  # a second resume racing the first


def test_a_resume_never_takes_renames_below_zero(account):
    job_id = running(account)
    account.pause_job(job_id, [PendingProduct(name="Nivea", category="ambigu")])
    with pytest.raises(REFUSED):
        account.resume_job(job_id, -1)


def test_only_paused_jobs_are_abandoned(account):
    job_id = running(account)
    account.abandon_jobs()
    assert account.job(job_id).status == "running"

    account.pause_job(job_id, [PendingProduct(name="Nivea", category="ambigu")])
    account.abandon_jobs(str(uuid.uuid4()))  # another job's id
    assert account.job(job_id).status == "paused"
    account.abandon_jobs()
    assert account.job(job_id).status == "abandoned"


def test_stale_jobs_are_the_running_ones_started_before(account):
    job_id = running(account)
    assert account.fail_stale_jobs(datetime.now(UTC) - timedelta(minutes=1), "orphelin") == []

    assert account.fail_stale_jobs(datetime.now(UTC) + timedelta(minutes=1), "orphelin") == [job_id]
    assert (account.job(job_id).status, account.job(job_id).error) == ("failed", "orphelin")

    paused = account.start_job("symptoms", 1).id
    account.pause_job(paused, [PendingProduct(name="Nivea", category="ambigu")])
    assert account.fail_stale_jobs(datetime.now(UTC) + timedelta(minutes=1), "orphelin") == []


def test_another_accounts_job_is_not_found(account):
    assert account.job(str(uuid.uuid4())) is None


# -- quotas ----------------------------------------------------------------------------


def test_the_days_quota_then_the_credits_then_a_refusal(account):
    spend_the_day(account)
    grant_credits(account, 1)
    assert account.consume("analyses") == "ok"
    assert account.consume("analyses") == "user"


@pytest.mark.parametrize("kind", ["chat_messages", "chat_suggestions"])
def test_each_chat_kind_has_its_own_day(account, kind):
    spend_the_day(account, kind)
    other = "chat_suggestions" if kind == "chat_messages" else "chat_messages"
    assert account.consume(other) == "ok"


def test_a_service_wide_refusal_spends_nothing(account):
    fill_the_service(account, True)
    try:
        assert account.consume("analyses") == "global"
    finally:
        fill_the_service(account, False)
    spend_the_day(account)  # the whole day is left

    grant_credits(account, 1)
    fill_the_service(account, True)
    try:
        assert account.consume("analyses") == "global"
    finally:
        fill_the_service(account, False)
    assert account.consume("analyses") == "ok"  # and the credit too


def test_a_failed_job_gives_its_unit_back_to_the_day_once(account):
    account.insert_version(week("Nivea"), trial=False)
    for _ in range(account.limits()["analyses"] - 1):
        assert account.consume("analyses") == "ok"
    job_id = booked_and_failed(account)
    assert account.consume("analyses") == "user"

    account.refund(job_id)
    account.refund(job_id)  # the stale check closing it too, say

    assert account.consume("analyses") == "ok"
    assert account.consume("analyses") == "user"


def test_a_unit_paid_with_a_credit_goes_back_to_the_credits(account):
    account.insert_version(week("Nivea"), trial=False)
    spend_the_day(account)
    grant_credits(account, 1)
    job_id = booked_and_failed(account)
    assert account.consume("analyses") == "user"

    account.refund(job_id)

    assert account.consume("analyses") == "ok"


def test_a_refund_needs_a_failed_job_that_booked_a_unit(account):
    account.insert_version(week("Nivea"), trial=False)
    unbooked = account.start_job("symptoms", 1).id
    account.fail_job(unbooked, "panne")
    account.refund(unbooked)  # it booked nothing: nothing to give

    job_id = account.start_job("symptoms", 1).id
    for _ in range(account.limits()["analyses"]):
        assert account.consume("analyses") == "ok"
    account.refund(job_id)  # still running: not a failure (yet)

    assert account.consume("analyses") == "user"


def test_three_refunds_a_day_at_most(account):
    account.insert_version(week("Nivea"), trial=False)
    failed = [booked_and_failed(account) for _ in range(4)]
    for _ in range(account.limits()["analyses"] - 4):
        assert account.consume("analyses") == "ok"

    for job_id in failed:
        account.refund(job_id)

    for _ in range(3):
        assert account.consume("analyses") == "ok"
    assert account.consume("analyses") == "user"


# -- routine versions and Mes produits -------------------------------------------------


def test_a_saved_version_enters_its_products_and_a_trial_is_not_the_routine(account):
    assert account.insert_version(week("Nivea", evening=("Serum",)), trial=False) == 1
    assert account.insert_version(week("Nivea", "Toner"), trial=True) == 2

    assert set(account.owned_products()) == {"Nivea", "Serum", "Toner"}
    assert account.current_version().version == 1
    assert [v.version for v in account.versions()] == [1, 2]
    assert account.versions()[1].adopted_at is None


def test_an_adopted_trial_becomes_the_routine_and_only_a_trial_is_deleted(account):
    account.insert_version(week("Nivea"), trial=False)
    account.insert_version(week("Toner"), trial=True)
    account.insert_version(week("Serum"), trial=True)

    assert account.delete_trial(1) is False
    assert account.adopt_version(2) is True
    assert account.current_version().version == 2
    assert account.delete_trial(2) is False
    assert account.delete_trial(3) is True
    assert account.version(3) is None
    assert account.adopt_version(3) is False  # deleted: out of every list
    assert [v.version for v in account.versions()] == [1, 2, 3]  # kept, softly


def test_a_rename_merges_into_a_name_already_in_the_moment(account):
    account.insert_version(week("Nivea", "Nivea Creme", evening=("Nivea",)), trial=False)
    account.add_product(key := f"contract {uuid.uuid4()}", "Nivea", {})
    account.own_product("Nivea", key)

    account.rename_product(1, "Nivea", "Nivea Creme")

    monday = account.version(1).days["monday"]
    assert [i.name for i in monday.morning] == ["Nivea Creme"]
    assert [i.name for i in monday.evening] == ["Nivea Creme"]
    assert account.owned_products() == {"Nivea Creme": None}


def test_a_removed_product_leaves_the_version_and_mes_produits(account):
    account.insert_version(week("Nivea", "Toner", evening=("Nivea",)), trial=False)

    account.remove_product(1, "Nivea")

    monday = account.version(1).days["monday"]
    assert [i.name for i in monday.morning] == ["Toner"]
    assert monday.evening == []
    assert set(account.owned_products()) == {"Toner"}


def test_a_product_keeps_its_sheet_unless_given_another(account):
    first, second = f"contract {uuid.uuid4()}", f"contract {uuid.uuid4()}"
    account.add_product(first, "Nivea", {})
    account.add_product(second, "Nivea Creme", {})
    account.own_product("Nivea", first)
    account.own_product("Nivea")
    assert account.owned_products() == {"Nivea": first}

    account.own_product("Nivea", second)
    assert account.owned_products() == {"Nivea": second}
    account.disown_product("Nivea")
    assert account.owned_products() == {}


def test_a_product_links_to_a_sheet_that_exists(account):
    with pytest.raises(REFUSED):
        account.own_product("Nivea", f"contract {uuid.uuid4()}")


# -- chat --------------------------------------------------------------------------------


def book_chat(account, count: int) -> None:
    for _ in range(count):
        account.book("chat_messages")


def chat_used(account) -> int:
    if isinstance(account, FakeDatabase):
        return account.used["chat_messages"]
    today = datetime.now(UTC).date().isoformat()
    rows = (
        supa._writer()
        .table("quota_usage")
        .select("chat_messages")
        .eq("user_id", account.user_id)
        .eq("day", today)
        .execute()
        .data
    )
    return rows[0]["chat_messages"] if rows else 0


def test_an_unfinished_answer_gives_its_message_back_three_times_a_day(account):
    account.refund_message()  # nothing booked: nothing to give back
    assert chat_used(account) == 0

    book_chat(account, 5)
    for _ in range(4):
        account.refund_message()

    assert chat_used(account) == 2


# -- analyses and the shared product cache ---------------------------------------------


def test_an_analysis_needs_its_version(account):
    with pytest.raises(REFUSED):
        account.insert_analysis(Analysis(routine_version=1, symptoms="rougeurs"))


def test_analyses_come_newest_first_and_filtered(account):
    account.insert_version(week("Nivea"), trial=False)
    account.insert_version(week("Toner"), trial=True)
    assert account.latest_analysis_id() is None
    for version, kind in ((1, "symptoms"), (2, "review"), (1, "review")):
        newest = account.insert_analysis(
            Analysis(kind=kind, routine_version=version, symptoms=kind)
        )
    assert account.latest_analysis_id() == newest

    assert [(a.routine_version, a.kind) for a in account.analyses()] == [
        (1, "review"),
        (2, "review"),
        (1, "symptoms"),
    ]
    assert [a.kind for a in account.analyses(version=1, limit=1)] == ["review"]
    assert [a.routine_version for a in account.analyses(kind="review")] == [1, 2]


def test_the_first_sheet_and_alias_written_win(account):
    key = f"contract {uuid.uuid4()}"
    account.add_product(key, "Nivea", {"inci": ["a"]})
    account.add_product(key, "Autre", {"inci": ["b"]})
    account.add_alias(f"{key} alias", key)
    account.add_alias(f"{key} alias", "autre")

    assert account.product(key) == {"inci": ["a"]}
    assert (key, "Nivea") in account.product_names()
    assert account.alias(f"{key} alias") == key
