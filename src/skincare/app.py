"""Streamlit UI. All displayed text is in French; code stays in English."""

from __future__ import annotations

import streamlit as st

from skincare import product_cache, tracing
from skincare.agent import run_analysis
from skincare.models import (
    DAY_LABELS,
    DAYS,
    MOMENT_LABELS,
    Analysis,
    DayRoutine,
    RoutineVersion,
    Store,
)
from skincare.storage import load_store, save_store


def field_key(day: str, moment: str) -> str:
    return f"field_{day}_{moment}"


def seed_fields(store: Store, version: RoutineVersion) -> None:
    """Fill the widget state from a version, once per loaded version.

    The token must be stable across reruns (otherwise the fields are wiped while typing)
    yet change when a late localStorage answer brings a different history.
    """
    token = (version.version, len(store.versions))
    if st.session_state.get("seeded") == token:
        return
    for day in DAYS:
        routine = version.days.get(day, DayRoutine())
        st.session_state[field_key(day, "morning")] = routine.morning
        st.session_state[field_key(day, "evening")] = routine.evening
    st.session_state.symptoms = store.symptoms
    st.session_state.seeded = token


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


def show_analysis(analysis: Analysis) -> None:
    st.caption(f"Analyse du {analysis.created_at:%d/%m/%Y à %H:%M}")
    if analysis.summary:
        st.write(analysis.summary)
    if analysis.causes:
        st.markdown("**Causes probables**")
        for cause in analysis.causes:
            st.markdown(f"- {cause}")
    if analysis.products:
        st.markdown("**Produits analysés**")
        for product in analysis.products:
            with st.expander(product.name):
                if product.key_ingredients:
                    st.markdown("Ingrédients clés : " + ", ".join(product.key_ingredients))
                if product.notes:
                    st.write(product.notes)
                for source in product.sources:
                    st.markdown(f"- [{source}]({source})")
    if analysis.adjustments:
        st.markdown("**Ajustements proposés**")
        for adjustment in analysis.adjustments:
            st.markdown(
                f"- **{adjustment.target}** — {adjustment.change}  \n  _{adjustment.reason}_"
            )


def main() -> None:
    st.set_page_config(page_title="Routine skincare", page_icon="🧴", layout="wide")
    store = load_store()
    current = store.current()
    seed_fields(store, current)

    st.title("🧴 Ma routine skincare")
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

        if st.button("Enregistrer (nouvelle version)", type="primary", key="save_routine"):
            store.symptoms = st.session_state.symptoms
            version = store.save_version(collect_days())
            save_store(store)
            if version is None:
                st.info("Routine inchangée, symptômes mis à jour.")
            else:
                st.session_state.seeded = (version.version, len(store.versions))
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
            try:
                with st.spinner("Analyse en cours…"):
                    analysis = run_analysis(current, store.symptoms)
            except Exception as error:  # noqa: BLE001 - surfaced to the user, not a traceback
                st.error(f"L'analyse a échoué : {error}")
            else:
                store.analyses.append(analysis)
                save_store(store)
                show_analysis(analysis)

        if st.button("Vider le cache produits"):
            product_cache.clear()
            st.info("Cache vidé : la prochaine analyse relancera la recherche en ligne.")

        previous = store.analyses_for(current.version)
        if previous:
            st.divider()
            st.markdown(f"### Analyses enregistrées pour la version V{current.version}")
            for analysis in reversed(previous):
                show_analysis(analysis)
                st.divider()

    with history_tab:
        if not store.versions:
            st.info("Aucune version enregistrée.")
        else:
            labels = {
                f"V{v.version} — {v.created_at:%d/%m/%Y %H:%M}": v.version
                for v in reversed(store.versions)
            }
            choice = st.selectbox("Version", list(labels))
            selected = store.versions[labels[choice] - 1]
            show_week(selected)

            if st.button("Restaurer cette version", key="restore_version"):
                version = store.save_version(selected.days)
                save_store(store)
                if version is None:
                    st.info("Aucun changement détecté")
                else:
                    st.success(f"Version V{version.version} enregistrée")
                    st.session_state.pop("seeded", None)

            analyses = store.analyses_for(selected.version)
            if analyses:
                st.divider()
                st.markdown("### Analyses liées")
                for analysis in reversed(analyses):
                    show_analysis(analysis)
                    st.divider()


if __name__ == "__main__":
    main()
