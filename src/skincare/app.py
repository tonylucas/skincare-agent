"""Streamlit UI. All displayed text is in French; code stays in English."""

from __future__ import annotations

import streamlit as st
from dotenv import load_dotenv

from skincare import chat, product_cache, tracing

# Before anything imports the Langfuse SDK: its client is a singleton built from the
# environment on first import, and one built without keys stays disabled for the process.
load_dotenv()
from skincare.agent import run_analysis
from skincare.models import (
    DAY_LABELS,
    DAYS,
    MOMENT_LABELS,
    SCORE_ALERT,
    SCORE_GOOD,
    Analysis,
    DayRoutine,
    ProductInfo,
    RoutineVersion,
    Store,
)
from skincare.storage import answered, load_store, save_store

NOT_READY = (
    "Le navigateur n'a pas encore rendu la main sur le stockage local. "
    "Rien n'a été enregistré : réessaie dans un instant."
)


def field_key(day: str, moment: str) -> str:
    return f"field_{day}_{moment}"


def seed_fields(store: Store, version: RoutineVersion, *, force: bool = False) -> None:
    """Fill the widget state from a version.

    The browser hands over its localStorage one rerun late, so seeding must never replace
    text that is already on screen — that is how a routine typed on page load used to be
    wiped. Restoring an old version is the one case that legitimately overwrites, hence
    `force`.
    """
    if not force and (not answered() or st.session_state.get("seeded") == version.version):
        return
    for day in DAYS:
        routine = version.days.get(day, DayRoutine())
        for moment in ("morning", "evening"):
            key = field_key(day, moment)
            if force or not st.session_state.get(key):
                st.session_state[key] = getattr(routine, moment)
    if force or not st.session_state.get("symptoms"):
        st.session_state.symptoms = store.symptoms
    if force or not st.session_state.get("profile"):
        st.session_state.profile = store.profile
    st.session_state.seeded = version.version


def collect_days() -> dict[str, DayRoutine]:
    return {
        day: DayRoutine(
            morning=st.session_state.get(field_key(day, "morning"), ""),
            evening=st.session_state.get(field_key(day, "evening"), ""),
        )
        for day in DAYS
    }


def show_week(version: RoutineVersion) -> None:
    """Read-only rendering of a week."""
    for day in DAYS:
        routine = version.days.get(day, DayRoutine())
        st.markdown(f"**{DAY_LABELS[day]}**")
        left, right = st.columns(2)
        for column, moment in ((left, "morning"), (right, "evening")):
            column.caption(MOMENT_LABELS[moment])
            column.text(getattr(routine, moment).strip() or "—")


PRIORITY_RANK = {"haute": 0, "moyenne": 1, "basse": 2}
PRIORITY_LABELS = {"haute": "🔴 Haute", "moyenne": "🟠 Moyenne", "basse": "🟢 Basse"}


def show_verdict(analysis: Analysis) -> None:
    """One coloured line telling at a glance whether the routine holds up."""
    if not analysis.products:
        # Nothing was analysed (empty routine): the 0 is a default, not a verdict.
        st.info(analysis.headline or analysis.summary)
        return
    if not analysis.score and not analysis.headline:
        # Analyses recorded before the score existed: no verdict to fake.
        st.info("Analyse enregistrée avant la notation : pas de score.")
        return
    if analysis.score < SCORE_ALERT:
        banner = st.error
    elif analysis.score >= SCORE_GOOD:
        banner = st.success
    else:
        banner = st.warning
    banner(f"**{analysis.score}/10** — {analysis.headline or analysis.summary}")


def show_products(products: list[ProductInfo], *, folded: bool) -> None:
    for product in products:
        container = st.expander(product.name) if folded else st.container()
        with container:
            if not folded:
                st.markdown(f"**{product.name}**")
            if product.key_ingredients:
                st.caption("Ingrédients clés : " + ", ".join(product.key_ingredients))
            if product.notes:
                st.write(product.notes)
            for source in product.sources:
                st.markdown(f"- [{source}]({source})")


def show_analysis(analysis: Analysis, *, folded: bool = True) -> None:
    """Render one analysis. `folded=False` when already inside an expander (no nesting)."""
    st.caption(f"Analyse du {analysis.created_at:%d/%m/%Y à %H:%M}")
    show_verdict(analysis)
    if analysis.summary and analysis.summary != analysis.headline:
        st.write(analysis.summary)

    if analysis.adjustments:
        st.markdown("#### Ajustements proposés")
        ranked = sorted(analysis.adjustments, key=lambda a: PRIORITY_RANK.get(a.priority, 1))
        for adjustment in ranked:
            label = PRIORITY_LABELS.get(adjustment.priority, adjustment.priority)
            st.markdown(
                f"{label} · **{adjustment.target}** — {adjustment.change}  \n_{adjustment.reason}_"
            )
    if analysis.causes:
        st.markdown("#### Causes probables")
        for cause in analysis.causes:
            st.markdown(f"- {cause}")
    if analysis.products:
        st.markdown("#### Produits analysés")
        show_products(analysis.products, folded=folded)


def show_saved_analyses(store: Store, current_version: int) -> None:
    """Every recorded analysis, newest first, each tied to the version it ran on."""
    if not store.analyses:
        return
    st.divider()
    st.markdown("### Analyses enregistrées")
    st.caption(f"Version courante : V{current_version}")
    scope = st.radio(
        "Portée",
        ("Toutes les versions", "Version courante"),
        horizontal=True,
        label_visibility="collapsed",
        key="analyses_scope",
    )
    analyses = store.analyses
    if scope == "Version courante":
        analyses = store.analyses_for(current_version)
    if not analyses:
        st.info("Aucune analyse pour cette version.")
        return
    for analysis in sorted(analyses, key=lambda a: a.created_at, reverse=True):
        title = f"V{analysis.routine_version} — {analysis.created_at:%d/%m/%Y à %H:%M}"
        with st.expander(title):
            show_analysis(analysis, folded=False)


def show_chat(store: Store, version: RoutineVersion) -> None:
    """Conversation about this routine version, persisted with everything else."""
    st.divider()
    st.markdown(f"### Poser une question sur la version V{version.version}")
    analyses = store.analyses_for(version.version)
    latest = max(analyses, key=lambda a: a.created_at) if analyses else None
    if latest is None:
        st.info("Lance d'abord une analyse : la conversation s'appuie sur ses conclusions.")
        return

    messages = store.messages_for(version.version)
    for message in messages:
        with st.chat_message(message.role):
            st.markdown(message.content)

    question = st.chat_input("Ta question sur cette analyse")
    if not question:
        return
    # Copied before the question is appended: messages_for() hands back the live list.
    history = list(messages)
    try:
        with st.spinner("Réflexion…"):
            reply = chat.answer(question, history, chat.build_context(version, latest))
    except Exception as error:  # noqa: BLE001 - surfaced to the user, not a traceback
        st.error(f"La réponse a échoué : {error}")
        return
    store.add_message(version.version, "user", question)
    store.add_message(version.version, "assistant", reply)
    # Same rule as everywhere else: st.rerun() aborts the script before the write
    # component reaches the browser, so the write is deferred to the next run.
    st.session_state.pending_save = store
    st.rerun()


def main() -> None:
    st.set_page_config(page_title="Routine skincare", page_icon="🧴", layout="wide")
    # Restoring a version needs a rerun to refresh the fields, but st.rerun() aborts the
    # script before the write component reaches the browser. So the write is deferred to
    # the top of the next run, before anything is rendered.
    pending = st.session_state.pop("pending_save", None)
    if pending is not None and not save_store(pending):
        st.error(NOT_READY)

    store = load_store()
    current = store.current()
    seed_fields(store, current, force=st.session_state.pop("force_seed", False))

    st.title("🧴 Ma routine skincare")
    flash = st.session_state.pop("flash", None)
    if flash:
        st.success(flash)
    routine_tab, analysis_tab, history_tab = st.tabs(["Ma routine", "Analyse", "Historique"])

    with routine_tab:
        st.subheader(f"Version {current.version} — {current.created_at:%d/%m/%Y}")
        st.caption("Un produit par ligne.")
        expanded = st.session_state.get("expand_all", False)
        # Toggled before the expanders are rendered, so a single click is enough.
        if st.button("Tout replier" if expanded else "Tout déplier"):
            expanded = not expanded
            st.session_state.expand_all = expanded
        for day in DAYS:
            with st.expander(DAY_LABELS[day], expanded=expanded):
                morning_col, evening_col = st.columns(2)
                morning_col.text_area(
                    MOMENT_LABELS["morning"], key=field_key(day, "morning"), height=140
                )
                evening_col.text_area(
                    MOMENT_LABELS["evening"], key=field_key(day, "evening"), height=140
                )

        st.text_area("Mes symptômes / problèmes de peau", key="symptoms", height=120)
        st.text_area(
            "Moi (facultatif)",
            key="profile",
            height=100,
            help="Âge, sexe, type de peau, ville ou climat, traitements en cours, "
            "grossesse… Tout ce qui change le diagnostic. Le modèle déduit le climat "
            "et l'ensoleillement de la ville indiquée.",
        )

        if st.button("Enregistrer (nouvelle version)", type="primary", key="save_routine"):
            store.symptoms = st.session_state.symptoms
            store.profile = st.session_state.profile
            version = store.save_version(collect_days())
            if not save_store(store):
                st.error(NOT_READY)
            elif version is None:
                st.info("Routine inchangée, symptômes mis à jour.")
            else:
                st.session_state.seeded = version.version
                st.success(f"Version V{version.version} enregistrée")

    with analysis_tab:
        current = store.current()
        st.subheader(f"Version courante : V{current.version}")
        st.caption("L'analyse porte sur la dernière version enregistrée.")
        if tracing.enabled():
            st.caption("Traces envoyées à Langfuse : entrées et sorties de chaque nœud.")
        if not store.versions:
            st.info("Enregistre d'abord ta routine : une analyse est liée à une version.")
        elif st.button("Lancer l'analyse", type="primary", key="run_analysis"):
            store.symptoms = st.session_state.get("symptoms", "")
            store.profile = st.session_state.get("profile", "")
            try:
                with st.spinner("Analyse en cours…"):
                    analysis = run_analysis(current, store.symptoms, store.profile)
            except Exception as error:  # noqa: BLE001 - surfaced to the user, not a traceback
                st.error(f"L'analyse a échoué : {error}")
            else:
                store.analyses.append(analysis)
                if not save_store(store):
                    st.error(NOT_READY)
                st.success("Analyse terminée, elle apparaît ci-dessous.")

        if st.button("Vider le cache produits"):
            product_cache.clear()
            st.info("Cache vidé : la prochaine analyse relancera la recherche en ligne.")

        show_chat(store, current)
        show_saved_analyses(store, current.version)

    with history_tab:
        if not store.versions:
            st.info("Aucune version enregistrée.")
        else:
            labels = {
                f"V{v.version} — {v.created_at:%d/%m/%Y %H:%M}": v.version
                for v in reversed(store.versions)
            }
            choice = st.selectbox("Version", list(labels))
            selected = store.get_version(labels[choice])
            show_week(selected)

            if st.button("Restaurer cette version", key="restore_version"):
                version = store.save_version(selected.days)
                if version is None:
                    st.info("Aucun changement détecté")
                else:
                    st.session_state.pending_save = store
                    st.session_state.force_seed = True
                    st.session_state.flash = f"Version V{version.version} enregistrée"
                    st.rerun()

            analyses = store.analyses_for(selected.version)
            if analyses:
                st.divider()
                st.markdown("### Analyses liées")
                for analysis in reversed(analyses):
                    show_analysis(analysis)
                    st.divider()


if __name__ == "__main__":
    main()
