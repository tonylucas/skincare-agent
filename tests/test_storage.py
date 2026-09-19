"""The store is one JSON blob in SQLite: it must round-trip and never lock the user out."""

from __future__ import annotations

from contextlib import closing

from skincare import db, storage
from skincare.models import DayRoutine, Store


def test_an_untouched_database_is_empty_and_reads_as_a_blank_store():
    assert storage.is_empty() is True
    assert storage.load_store() == Store()


def test_a_store_round_trips_through_the_database():
    store = Store(symptoms="rougeurs", profile="Homme, 35 ans")
    store.save_version({"monday": DayRoutine(morning="Cleanser")})
    store.add_message(1, "user", "pourquoi ?")

    storage.save_store(store)

    reloaded = storage.load_store()
    assert storage.is_empty() is False
    assert reloaded.symptoms == "rougeurs"
    assert reloaded.versions[0].days["monday"].morning == "Cleanser"
    assert [m.content for m in reloaded.messages_for(1)] == ["pourquoi ?"]


def test_saving_twice_replaces_the_single_row():
    storage.save_store(Store(symptoms="avant"))
    storage.save_store(Store(symptoms="après"))

    assert storage.load_store().symptoms == "après"
    with closing(db.connect()) as connection:
        assert connection.execute("SELECT count(*) FROM store").fetchone()[0] == 1


def test_a_corrupt_row_starts_fresh_and_is_left_on_disk_for_recovery():
    with closing(db.connect()) as connection, connection:
        connection.execute("INSERT INTO store (id, data) VALUES (1, ?)", ("{pas du json",))

    assert storage.load_store() == Store()
    with closing(db.connect()) as connection:
        assert connection.execute("SELECT data FROM store").fetchone()[0] == "{pas du json"
