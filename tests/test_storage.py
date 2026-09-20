"""The store is one JSON blob per user: it must round-trip and never lock anyone out."""

from __future__ import annotations

from skincare import storage
from skincare.models import DayRoutine, RoutineItem, Store


def test_an_empty_account_reads_as_a_blank_store(db):
    assert storage.load_store(db) == Store()


def test_a_store_round_trips_through_the_database(db):
    store = Store(symptoms="rougeurs", profile="Homme, 35 ans")
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Cleanser")])})
    store.add_message(1, "user", "pourquoi ?")

    storage.save_store(db, store)

    reloaded = storage.load_store(db)
    assert reloaded.symptoms == "rougeurs"
    assert reloaded.versions[0].days["monday"].active_names("morning") == ["Cleanser"]
    assert [m.content for m in reloaded.messages_for(1)] == ["pourquoi ?"]


def test_saving_twice_replaces_the_single_row(db):
    storage.save_store(db, Store(symptoms="avant"))
    storage.save_store(db, Store(symptoms="après"))

    assert storage.load_store(db).symptoms == "après"


def test_an_unreadable_row_starts_fresh_and_is_left_in_place_for_recovery(db):
    db.store = {"versions": "pas une liste"}

    assert storage.load_store(db) == Store()
    assert db.store == {"versions": "pas une liste"}
