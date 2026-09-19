"""Smoke test of the Streamlit UI with the browser localStorage component stubbed out.

The real component busy-waits for a browser answer, so it can never run headless.
Everything else (widgets, versioning, session state) is the real app.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from skincare import storage
from skincare.models import Store

APP = Path(__file__).parent.parent / "src" / "skincare" / "app.py"


class FakeLocalStorage:
    """In-memory stand-in for the streamlit_local_storage component."""

    def __init__(self) -> None:
        self.items: dict[str, str] = {}

    def getItem(self, item_key: str) -> str | None:
        return self.items.get(item_key)

    def setItem(self, item_key: str, value: str, key: str = "set") -> None:
        self.items[item_key] = value


def _run(monkeypatch: pytest.MonkeyPatch, fake: FakeLocalStorage) -> AppTest:
    monkeypatch.setattr(storage, "_local_storage", lambda: fake)
    return AppTest.from_file(str(APP), default_timeout=30).run()


def test_app_renders_without_any_stored_data(monkeypatch: pytest.MonkeyPatch) -> None:
    at = _run(monkeypatch, FakeLocalStorage())
    assert not at.exception
    assert at.title[0].value == "🧴 Ma routine skincare"


def test_saving_a_routine_creates_v1_and_reaches_local_storage(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeLocalStorage()
    at = _run(monkeypatch, fake)
    at.text_area(key="field_monday_morning").set_value("Nettoyant doux")
    at.text_area(key="symptoms").set_value("rougeurs sur les joues")
    at.button(key="save_routine").click().run()

    assert not at.exception
    assert any("V1 enregistrée" in element.value for element in at.success)
    stored = Store.model_validate_json(fake.items[storage.STORAGE_KEY])
    assert stored.versions[0].version == 1
    assert stored.versions[0].days["monday"].morning == "Nettoyant doux"
    assert stored.symptoms == "rougeurs sur les joues"


def test_a_saved_routine_survives_a_reload(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeLocalStorage()
    at = _run(monkeypatch, fake)
    at.text_area(key="field_friday_evening").set_value("Rétinol")
    at.button(key="save_routine").click().run()

    reloaded = _run(monkeypatch, fake)  # a fresh session reads back from localStorage
    assert not reloaded.exception
    assert reloaded.text_area(key="field_friday_evening").value == "Rétinol"
