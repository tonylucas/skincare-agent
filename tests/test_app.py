"""End-to-end tests of the UI. Storage is SQLite, so a save lands before the run ends."""

from __future__ import annotations

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from skincare.storage import load_store

APP = Path(__file__).parent.parent / "src" / "skincare" / "app.py"


def open_page() -> AppTest:
    return AppTest.from_file(str(APP), default_timeout=30).run()


def fill_and_save(at: AppTest, morning: str) -> AppTest:
    at.text_area(key="field_monday_morning").set_value(morning)
    return at.button(key="save_routine").click().run()


def test_the_page_renders_on_a_fresh_install():
    at = open_page()

    assert not at.exception
    assert at.title[0].value == "🧴 Ma routine skincare"


def test_a_second_version_does_not_overwrite_the_first():
    at = fill_and_save(open_page(), "Nettoyant doux")
    assert any("V1 enregistrée" in element.value for element in at.success)

    at = fill_and_save(at, "Nettoyant doux + acide salicylique")
    assert any("V2 enregistrée" in element.value for element in at.success)

    stored = load_store()
    assert [version.version for version in stored.versions] == [1, 2]
    assert stored.versions[1].days["monday"].morning == "Nettoyant doux + acide salicylique"


def test_the_latest_version_survives_a_page_reload():
    at = fill_and_save(open_page(), "Nettoyant doux")
    fill_and_save(at, "Nettoyant doux + acide salicylique")

    reloaded = open_page()  # a brand new session reads the database back

    assert not reloaded.exception
    assert "Version 2" in reloaded.subheader[0].value
    assert (
        reloaded.text_area(key="field_monday_morning").value == "Nettoyant doux + acide salicylique"
    )


def test_restoring_an_old_version_overwrites_the_fields():
    at = fill_and_save(open_page(), "Nettoyant doux")
    at = fill_and_save(at, "Acide salicylique")

    at.selectbox[0].select_index(1).run()  # V1, newest first
    at = at.button(key="restore_version").click().run()

    assert not at.exception
    assert at.text_area(key="field_monday_morning").value == "Nettoyant doux"
    assert [version.version for version in load_store().versions] == [1, 2, 3]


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
