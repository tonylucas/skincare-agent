"""End-to-end tests of the UI against a faithful fake of the localStorage component.

The fake reproduces the one behaviour that matters: the browser answers on the *next*
script run, never on the one that mounted the reader.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from skincare import storage
from skincare.models import DayRoutine, RoutineVersion, Store

APP = Path(__file__).parent.parent / "src" / "skincare" / "app.py"


class FakeBrowser:
    """Holds the localStorage content across page reloads."""

    def __init__(self, *, never_answers: bool = False) -> None:
        self.local_storage: dict[str, str] = {}
        self.answered = False
        self.never_answers = never_answers

    def reload(self) -> None:
        """A page refresh: the content survives, the component has to answer again."""
        self.answered = False

    def component(self, method: str, default=None, itemKey=None, itemValue=None, **kwargs):
        if method == "getAll":
            if not self.answered:
                self.answered = not self.never_answers
                return default  # first run of the session: nothing yet
            return dict(self.local_storage)
        if method == "setItem":
            self.local_storage[itemKey] = itemValue
        return None

    def stored(self) -> Store | None:
        raw = self.local_storage.get(storage.STORAGE_KEY)
        return Store.model_validate_json(raw) if raw else None


def open_page(browser: FakeBrowser, monkeypatch: pytest.MonkeyPatch) -> AppTest:
    """Load the page and let the browser answer, as a real session does."""
    monkeypatch.setattr(storage, "_st_local_storage", browser.component)
    at = AppTest.from_file(str(APP), default_timeout=30).run()
    return at.run()  # the component answered, Streamlit reruns


def fill_and_save(at: AppTest, morning: str) -> AppTest:
    at.text_area(key="field_monday_morning").set_value(morning)
    return at.button(key="save_routine").click().run()


def test_page_renders_before_the_browser_has_answered(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(storage, "_st_local_storage", FakeBrowser().component)
    at = AppTest.from_file(str(APP), default_timeout=30).run()

    assert not at.exception
    assert at.title[0].value == "🧴 Ma routine skincare"


def test_saving_before_the_browser_answered_is_refused_not_silent(
    monkeypatch: pytest.MonkeyPatch,
):
    browser = FakeBrowser(never_answers=True)
    browser.local_storage[storage.STORAGE_KEY] = Store(
        versions=[], symptoms="historique précieux"
    ).model_dump_json()
    monkeypatch.setattr(storage, "_st_local_storage", browser.component)

    at = fill_and_save(AppTest.from_file(str(APP), default_timeout=30).run(), "Nettoyant")

    assert not at.exception
    assert any("n'a pas encore rendu la main" in error.value for error in at.error)
    assert at.success == []
    assert browser.stored().symptoms == "historique précieux"  # untouched


def test_a_second_version_does_not_overwrite_the_first(monkeypatch: pytest.MonkeyPatch):
    browser = FakeBrowser()
    at = open_page(browser, monkeypatch)

    at = fill_and_save(at, "Nettoyant doux")
    assert any("V1 enregistrée" in element.value for element in at.success)

    at = fill_and_save(at, "Nettoyant doux + acide salicylique")
    assert any("V2 enregistrée" in element.value for element in at.success)

    stored = browser.stored()
    assert [version.version for version in stored.versions] == [1, 2]
    assert stored.versions[1].days["monday"].morning == "Nettoyant doux + acide salicylique"


def test_the_latest_version_survives_a_page_refresh(monkeypatch: pytest.MonkeyPatch):
    browser = FakeBrowser()
    at = open_page(browser, monkeypatch)
    at = fill_and_save(at, "Nettoyant doux")
    fill_and_save(at, "Nettoyant doux + acide salicylique")

    browser.reload()
    reloaded = open_page(browser, monkeypatch)

    assert not reloaded.exception
    assert "Version 2" in reloaded.subheader[0].value
    assert (
        reloaded.text_area(key="field_monday_morning").value == "Nettoyant doux + acide salicylique"
    )


def test_typing_before_the_browser_answers_is_not_wiped(monkeypatch: pytest.MonkeyPatch):
    """The regression: the localStorage answer lands a rerun late and used to reseed the
    widgets from the stored version, erasing what had just been typed."""
    browser = FakeBrowser()
    browser.local_storage[storage.STORAGE_KEY] = Store(
        versions=[RoutineVersion(version=1, days={"monday": DayRoutine(morning="Ancien")})]
    ).model_dump_json()
    monkeypatch.setattr(storage, "_st_local_storage", browser.component)

    at = AppTest.from_file(str(APP), default_timeout=30).run()  # browser silent so far
    at.text_area(key="field_monday_morning").set_value("Nouvelle routine")
    at = at.run()  # the browser answers on this rerun

    assert at.text_area(key="field_monday_morning").value == "Nouvelle routine"

    at = at.button(key="save_routine").click().run()
    stored = browser.stored()
    assert [version.version for version in stored.versions] == [1, 2]
    assert stored.versions[1].days["monday"].morning == "Nouvelle routine"


def test_restoring_an_old_version_overwrites_the_fields(monkeypatch: pytest.MonkeyPatch):
    browser = FakeBrowser()
    at = open_page(browser, monkeypatch)
    at = fill_and_save(at, "Nettoyant doux")
    at = fill_and_save(at, "Acide salicylique")

    at.selectbox[0].select_index(1).run()  # V1, newest first
    at = at.button(key="restore_version").click().run()

    assert not at.exception
    assert at.text_area(key="field_monday_morning").value == "Nettoyant doux"
    assert [version.version for version in browser.stored().versions] == [1, 2, 3]


def test_an_empty_routine_is_not_shown_as_a_zero_out_of_ten(monkeypatch: pytest.MonkeyPatch):
    """`run_analysis` returns score=0 when there is no product: that is a default, not a
    verdict, and must not be banner-ed as an alarming 0/10."""
    from skincare import app
    from skincare.models import Analysis, ProductInfo

    banners: list[tuple[str, str]] = []
    for name in ("error", "warning", "success", "info"):
        monkeypatch.setattr(app.st, name, lambda message, _n=name: banners.append((_n, message)))

    app.show_verdict(Analysis(routine_version=1, symptoms="x", headline="Aucun produit."))
    assert banners == [("info", "Aucun produit.")]

    banners.clear()
    app.show_verdict(
        Analysis(
            routine_version=1,
            symptoms="x",
            score=3,
            headline="Trop d'acides.",
            products=[ProductInfo(name="Retinol")],
        )
    )
    assert banners == [("error", "**3/10** — Trop d'acides.")]
