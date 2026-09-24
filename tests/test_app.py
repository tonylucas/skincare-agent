"""End-to-end tests of the UI, logged in against a fake database."""

from __future__ import annotations

from pathlib import Path

import pytest
from conftest import FakeDatabase
from streamlit.testing.v1 import AppTest

from skincare.models import DayRoutine, RoutineItem, Store
from skincare.storage import save_store

APP = Path(__file__).parent.parent / "src" / "skincare" / "app.py"


def open_page(db=None) -> AppTest:
    """Start the app already logged in: the fake database stands in for the session."""
    at = AppTest.from_file(str(APP), default_timeout=30)
    at.session_state["db"] = db if db is not None else FakeDatabase()
    return at.run()


def test_a_logged_out_visitor_gets_the_login_screen_and_the_disclaimer():
    at = AppTest.from_file(str(APP), default_timeout=30).run()

    assert not at.exception
    # Only the two sign-in forms: nothing of the app itself is reachable.
    assert [button.label for button in at.button] == ["Se connecter", "Créer le compte"]
    assert any("pas un avis médical" in block.value for block in at.info)


def test_the_page_renders_on_a_fresh_install():
    at = open_page()

    assert not at.exception
    assert at.title[0].value == "🧴 Ma routine skincare"


def test_a_saved_routine_is_rendered_back(db):
    store = Store()
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    save_store(db, store)

    at = open_page(db)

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


def test_a_spent_quota_blocks_the_analysis_before_any_model_call(db):
    """The quota exists to cap the bill: it is checked before the agent is even built."""
    store = Store()
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    save_store(db, store)
    db.used["analyses"] = 999

    at = open_page(db)
    at.button(key="run_analysis").click().run()

    assert not at.exception
    assert any("Limite de" in block.value for block in at.warning)


def test_an_empty_day_still_offers_a_place_to_type():
    """Regression: from a list of dicts, Streamlit infers the columns from the data, so a
    fresh routine rendered an editor with no column and no way to enter a product."""
    from skincare import app

    frame = app.tags_frame(DayRoutine(), "morning")

    assert list(frame.columns) == ["Produit", "Actif"]
    assert frame.empty


def test_without_a_stable_secret_nothing_is_written_to_the_browser(monkeypatch):
    """A rotating secret would make the cookie unreadable after every restart, so no
    secret means no cookie at all rather than a cookie nobody can decrypt."""
    from skincare import app

    monkeypatch.delenv("SKINCARE_COOKIE_SECRET", raising=False)
    assert app.cookies() is None
    app.write_cookie(None, "jeton")  # no-op rather than raising


def test_the_service_ceiling_is_not_blamed_on_the_person(db):
    """When every account together has used the day's analyses, telling this one that
    it spent its own five would be false."""
    store = Store()
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    save_store(db, store)
    db.service_exhausted = True

    at = open_page(db)
    at.button(key="run_analysis").click().run()

    assert not at.exception
    assert any("service gratuit" in block.value for block in at.warning)
    assert db.used["analyses"] == 0


def test_the_account_tab_shows_the_limits_from_the_database(db):
    db.ceilings["analyses"] = 12
    db.granted["analyses"] = 3

    at = open_page(db)

    assert not at.exception
    assert any(metric.value == "0/12" for metric in at.metric)
    assert any("3 en crédits offerts" in caption.value for caption in at.caption)


def test_a_failing_analysis_never_shows_the_raw_exception(db, monkeypatch):
    """Strangers read this page: an endpoint or a host name in an error message is a
    detail of the infrastructure handed to whoever is looking."""
    import skincare.agent

    def explode(*args, **kwargs):
        raise RuntimeError("https://secret-resource.services.ai.azure.com a refusé")

    monkeypatch.setattr(skincare.agent, "run_analysis", explode)
    store = Store()
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    save_store(db, store)

    at = open_page(db)
    at.button(key="run_analysis").click().run()

    shown = " ".join(block.value for block in at.error)
    assert "L'analyse a échoué" in shown
    assert "azure" not in shown


def test_the_export_holds_everything_the_person_entered(db):
    """GDPR portability: the file must load back into the same store, not a summary."""
    from skincare import app

    store = Store(symptoms="peau grasse", profile="34 ans, Lyon")
    store.save_version({"monday": DayRoutine(morning=[RoutineItem(name="Nettoyant doux")])})
    store.add_message(1, "user", "et le SPF ?")
    save_store(db, store)

    assert Store.model_validate_json(app.export(store)) == store

    at = open_page(db)
    assert not at.exception
    assert at.get("download_button")  # and the account tab offers it


def test_no_account_is_created_without_the_health_data_consent(monkeypatch):
    """Explicit consent is the legal basis for symptoms (GDPR art. 9.2.a): the form must
    refuse before anything reaches Supabase."""
    from skincare import supa

    calls = []
    monkeypatch.setattr(supa, "configured", lambda: True)
    monkeypatch.setattr(supa, "sign_up", lambda *args: calls.append(args))

    at = AppTest.from_file(str(APP), default_timeout=30).run()
    at.text_input(key="signup_email").input("quelquun@example.org")
    at.text_input(key="signup_password").input("un-mot-de-passe-long")
    next(b for b in at.button if b.label == "Créer le compte").click().run()

    assert calls == []
    assert any("consentement est nécessaire" in block.value for block in at.error)

    at.checkbox(key="signup_consent").check()
    next(b for b in at.button if b.label == "Créer le compte").click().run()
    assert len(calls) == 1


def test_the_legal_notice_names_the_publisher_and_both_hosts():
    from skincare import app

    for required in ("Tony Lucas", "hello@tony-lucas.com", "Fly.io, Inc.", "Supabase Pte. Ltd."):
        assert required in app.LEGAL
    assert "Responsable du traitement" in app.PRIVACY
