"""End-to-end tests of the UI. Storage is SQLite, so a save lands before the run ends."""

from __future__ import annotations

from pathlib import Path

import pytest
from streamlit.testing.v1 import AppTest

from skincare.models import DayRoutine, RoutineItem, Store
from skincare.storage import save_store

APP = Path(__file__).parent.parent / "src" / "skincare" / "app.py"


def open_page() -> AppTest:
    return AppTest.from_file(str(APP), default_timeout=30).run()


def test_the_page_renders_on_a_fresh_install():
    at = open_page()

    assert not at.exception
    assert at.title[0].value == "🧴 Ma routine skincare"


def test_a_saved_routine_is_rendered_back():
    store = Store()
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    save_store(store)

    at = open_page()

    assert not at.exception
    assert "Version 1" in at.subheader[0].value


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
