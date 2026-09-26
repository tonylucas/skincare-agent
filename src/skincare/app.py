"""Streamlit UI. All displayed text is in French; code stays in English."""

from __future__ import annotations

import logging
import os
from datetime import UTC, datetime

import pandas as pd
import streamlit as st
from dotenv import load_dotenv
from streamlit_cookies_manager import EncryptedCookieManager
from supabase import AuthApiError

from skincare import chat, supa, tracing

# Before anything imports the Langfuse SDK: its client is a singleton built from the
# environment on first import, and one built without keys stays disabled for the process.
load_dotenv()
from skincare.agent import run_analysis
from skincare.models import (
    DAY_LABELS,
    DAYS,
    MOMENT_LABELS,
    MOMENTS,
    SCORE_ALERT,
    SCORE_GOOD,
    Analysis,
    DayRoutine,
    ProductInfo,
    RoutineItem,
    RoutineVersion,
    Store,
)
from skincare.storage import UnreadableStore, load_store, save_store
from skincare.supa import Database

logger = logging.getLogger(__name__)


def editor_key(day: str, moment: str, version: int) -> str:
    """Identity of one editor. It changes when the content must be reloaded from scratch:
    a new or restored version, or a week copied from one day onto the others."""
    return f"tags_{day}_{moment}_v{version}_{st.session_state.get('editor_generation', 0)}"


def tags_frame(routine: DayRoutine, moment: str) -> pd.DataFrame:
    """The editor's data, as a typed frame.

    A frame rather than a list of dicts: from a list, Streamlit infers the columns from
    the data, so an empty day rendered a table with no column at all — nothing to type
    in, no row to add. The dtypes also keep an empty frame from arriving as `object`.
    """
    return pd.DataFrame(
        {
            "Produit": pd.Series([item.name for item in routine.items(moment)], dtype="string"),
            "Actif": pd.Series([item.active for item in routine.items(moment)], dtype="bool"),
        }
    )


def edit_tags(routine: DayRoutine, moment: str, version: int, day: str, container) -> list:
    """One editable tag list: add a row, delete it, or untick it to keep it around."""
    edited = container.data_editor(
        tags_frame(routine, moment),
        key=editor_key(day, moment, version),
        num_rows="dynamic",
        hide_index=True,
        width="stretch",
        column_config={
            "Produit": st.column_config.TextColumn("Produit", required=True),
            "Actif": st.column_config.CheckboxColumn("Actif", default=True),
        },
    )
    return [
        RoutineItem(name=name.strip(), active=bool(active))
        for name, active in zip(edited["Produit"], edited["Actif"], strict=True)
        if isinstance(name, str) and name.strip()
    ]


def copy_over_the_week(day_routine: DayRoutine) -> None:
    """Put one day's morning and evening on all seven days, in the editors.

    Nothing is saved: the week lands in the editors and the person still presses
    « Enregistrer ». The override has to outlive the rerun, because a data editor merges
    its edits onto whatever it is handed — handing it the old week back would undo it.
    """
    st.session_state.week_override = {day: day_routine.model_copy(deep=True) for day in DAYS}
    st.session_state.editor_generation = st.session_state.get("editor_generation", 0) + 1
    st.rerun()


def show_week(version: RoutineVersion) -> None:
    """Read-only rendering of a week. Disabled tags are shown struck through."""
    for day in DAYS:
        routine = version.days.get(day, DayRoutine())
        st.markdown(f"**{DAY_LABELS[day]}**")
        left, right = st.columns(2)
        for column, moment in ((left, "morning"), (right, "evening")):
            column.caption(MOMENT_LABELS[moment])
            tags = [
                item.name if item.active else f"~~{item.name}~~" for item in routine.items(moment)
            ]
            column.markdown(" · ".join(tags) or "—")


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
    if analysis.kind == "review":
        st.caption(
            f"Revue de la V{analysis.routine_version} du "
            f"{analysis.created_at:%d/%m/%Y à %H:%M}, au regard des symptômes constatés "
            f"sur la V{analysis.baseline_version}."
        )
    else:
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
                f"{label} · **{adjustment.when}** — {adjustment.change}  \n_{adjustment.reason}_"
            )
    # ponytail: plain lists until the V2 result screen is built (RESULTAT.md, step 2).
    if analysis.cause_reviews:
        st.markdown("#### Cause par cause")
        for review in analysis.cause_reviews:
            st.markdown(f"- **{review.status_label}** · {review.label} — {review.detail}")
    elif analysis.causes:
        st.markdown(
            "#### Causes reprises du diagnostic"
            if analysis.kind == "review"
            else "#### Causes probables"
        )
        for cause in analysis.causes:
            st.markdown(
                f"- {cause.label} _({cause.likelihood})_ — {cause.detail}".removesuffix(" — ")
            )
    if analysis.new_causes:
        st.markdown("#### Nouveaux problèmes")
        for cause in analysis.new_causes:
            st.markdown(
                f"- {cause.label} _({cause.likelihood})_ — {cause.detail}".removesuffix(" — ")
            )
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
        kind = "Revue" if analysis.kind == "review" else "Symptômes"
        title = f"V{analysis.routine_version} · {kind} — {analysis.created_at:%d/%m/%Y à %H:%M}"
        with st.expander(title):
            show_analysis(analysis, folded=False)


def fail(message: str, error: Exception) -> None:
    """Show a plain sentence; the exception goes to the logs, never to the page.

    A raw exception message can carry an endpoint, a host name or a detail of the
    infrastructure, and the people reading this page are strangers.
    """
    logger.error(message, exc_info=error)
    st.error(message)


def book(db: Database, kind: str) -> bool:
    """Spend one unit of quota, or say why not. True when the work may go ahead."""
    reason = db.consume(kind)
    if reason == "ok":
        return True
    if reason == "global":
        # Not this person's doing: telling them they used up their quota would be false.
        st.warning("Le service gratuit a atteint sa limite du jour. Reviens demain.")
    else:
        noun = "analyses" if kind == "analyses" else "messages"
        st.warning(
            f"Limite de {db.limits().get(kind, 0)} {noun} par jour atteinte. Reviens demain."
        )
    return False


def show_chat(db: Database, store: Store, version: RoutineVersion) -> None:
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

    if supa.paused():
        st.warning("Le chat est momentanément suspendu.")
        return
    question = st.chat_input("Ta question sur cette analyse")
    if not question:
        return
    if not book(db, "chat_messages"):
        return
    # Copied before the question is appended: messages_for() hands back the live list.
    history = list(messages)
    try:
        with st.spinner("Réflexion…"):
            reply = chat.answer(question, history, chat.build_context(version, latest))
    except Exception as error:  # noqa: BLE001 - surfaced to the user, not a traceback
        fail("La réponse a échoué. Réessaie dans un instant.", error)
        return
    store.add_message(version.version, "user", question)
    store.add_message(version.version, "assistant", reply)
    save_store(db, store)
    st.rerun()


DISCLAIMER = (
    "Cet outil propose des pistes cosmétiques à partir de ce que tu décris. Ce n'est "
    "pas un avis médical : en cas de douleur, de lésion ou d'aggravation, consulte un "
    "dermatologue."
)

CONTACT = "hello@tony-lucas.com"

PRIVACY = f"""
**Responsable du traitement** : Tony Lucas, particulier. Contact : {CONTACT}.

**Ce qui est stocké** : ton adresse e-mail (pour la connexion), ta routine, tes
symptômes, le texte libre de ton profil, les analyses et les conversations. Rien
d'autre : ne mets ni nom, ni adresse, ni coordonnées dans les champs libres.

**Pourquoi, et sur quelle base** : pour produire les analyses et répondre à tes
questions, rien d'autre — ni publicité, ni revente, ni profilage. Tes symptômes et ton
profil peuvent relever des données de santé : ils ne sont traités qu'avec ton
consentement explicite, donné à l'inscription (RGPD, art. 9.2.a). Le reste sert à faire
fonctionner le compte que tu as ouvert (art. 6.1.b).

**Qui y a accès** : toi seule ou toi seul. Les données sont cloisonnées par utilisateur
au niveau de la base de données.

**Combien de temps** : tant que ton compte existe. Sa suppression efface tout,
immédiatement et définitivement.

**Sous-traitants** : Supabase (base de données, hébergée à Dublin), Fly.io (serveur de
l'application, à Paris), Microsoft Azure AI Foundry (le modèle qui rédige les analyses,
ressource en Suède, traitement limité à la zone de données de l'UE), Langfuse
(observation technique des appels au modèle, hébergé dans l'UE). Supabase et Fly.io sont
des sociétés établies hors de l'Union européenne, mais tes données sont hébergées et
traitées dans l'Union. Ce que tu écris — symptômes, profil, questions — est masqué avant
d'arriver chez Langfuse ; le texte que le modèle rédige à partir de ces informations, lui,
y est envoyé, car c'est ce qui permet de vérifier la qualité des analyses.

**Recherche produits** : les noms de produits que tu saisis et les fiches trouvées en
ligne sont mutualisés entre tous les comptes, pour ne chercher chaque produit qu'une
fois. Ces lignes ne sont rattachées à aucun compte — elles ne sont donc pas effacées par
la suppression du tien. N'écris rien d'autre qu'un nom de produit dans ces champs.

**Tes droits** : accès et portabilité (« Télécharger mes données » dans « Mon compte »),
rectification (tout se modifie dans l'app), effacement et retrait du consentement
(« Supprimer mon compte »). Pour toute autre demande : {CONTACT}. Tu peux aussi adresser
une réclamation à la CNIL (cnil.fr).

**Cookie** : un seul, qui garde ta session ouverte d'un rafraîchissement à l'autre. Il
est strictement nécessaire au service et ne sert à aucun suivi, c'est pourquoi aucun
bandeau ne te le demande.
"""

LEGAL = f"""
**Éditeur et directeur de la publication** : Tony Lucas, particulier. Contact : {CONTACT}.

**Hébergement de l'application** : Fly.io, Inc., 2261 Market Street #4990,
San Francisco, CA 94114, États-Unis — legal@fly.io. Serveur situé à Paris.

**Hébergement des données** : Supabase Pte. Ltd., 65 Chulia Street #38-02/03, OCBC
Centre, Singapour 049513 — legal@supabase.io. Données situées à Dublin (Irlande).

**Nature du service** : un outil gratuit, sans publicité, qui propose des pistes
cosmétiques. Ce n'est pas un dispositif médical et il ne remplace pas l'avis d'un
dermatologue.
"""


COOKIE = "refresh_token"


def cookies() -> EncryptedCookieManager | None:
    """The browser cookie holding the refresh token, or None when it is not configured.

    `st.session_state` dies with the browser session, so without this a refresh logs the
    person out. Only the refresh token is stored: the access token lives an hour and is
    re-minted from it. The cookie is written by JavaScript, so it cannot be HttpOnly —
    any script on the page can read it. That is the known ceiling of this approach.
    """
    secret = os.environ.get("SKINCARE_COOKIE_SECRET")
    if not secret:
        # Without a stable secret the cookie would be unreadable after every restart.
        return None
    return EncryptedCookieManager(prefix="skincare/", password=secret)


def write_cookie(jar: EncryptedCookieManager | None, token: str) -> None:
    """Queue the cookie and let the run finish, which is the only time it is sent.

    `save()` renders a component, and a component only reaches the browser when the
    script completes: an `st.rerun()` in the same run throws the write away. So every
    cookie write happens here, called from `main`, with nothing rerunning afterwards.

    An empty string rather than a deletion: the library only queues a delete when the key
    is already in its parsed cookies, and it compares unprefixed keys against prefixed
    ones, so the delete is silently dropped. An empty token reads as absent everywhere.
    """
    if jar is None or st.session_state.get("cookie_token") == token:
        return
    try:
        jar[COOKIE] = token
        jar.save()
        st.session_state.cookie_token = token
    except Exception:
        logger.warning("Cookie de session non écrit.", exc_info=True)


def create_account(email: str, password: str) -> None:
    try:
        database = supa.sign_up(email, password)
    except AuthApiError as error:
        st.error(f"Création impossible : {error.message}")
    except Exception as error:  # noqa: BLE001 - anything else stays in the logs
        fail("Création impossible pour le moment. Réessaie dans un instant.", error)
    else:
        if database is None:
            st.success("Compte créé. Confirme ton adresse par e-mail, puis connecte-toi.")
        else:
            st.session_state.db = database
            st.rerun()


def show_login() -> None:
    """Email and password, nothing else: the less is asked, the less is at risk."""
    st.info(DISCLAIMER)
    if not supa.configured():
        st.error(
            "Configuration manquante : renseigne SUPABASE_URL et SUPABASE_PUBLISHABLE_KEY "
            "dans le fichier .env."
        )
        return
    tab_in, tab_up = st.tabs(["Se connecter", "Créer un compte"])
    with tab_in, st.form("signin"):
        email = st.text_input("E-mail", key="signin_email")
        password = st.text_input("Mot de passe", type="password", key="signin_password")
        if st.form_submit_button("Se connecter", type="primary"):
            try:
                st.session_state.db = supa.sign_in(email, password)
            except AuthApiError as error:  # written for end users: wrong password…
                st.error(f"Connexion impossible : {error.message}")
            except Exception as error:  # noqa: BLE001 - anything else stays in the logs
                fail("Connexion impossible pour le moment. Réessaie dans un instant.", error)
            else:
                st.rerun()
    with tab_up, st.form("signup"):
        st.caption("Aucune autre information n'est demandée, et rien ne t'oblige à en donner.")
        email = st.text_input("E-mail", key="signup_email")
        password = st.text_input("Mot de passe", type="password", key="signup_password")
        consent = st.checkbox(
            "J'accepte que les symptômes et le profil que je saisis, qui peuvent relever "
            "de la santé, soient traités pour produire mes analyses. Je peux retirer ce "
            "consentement à tout moment en supprimant mon compte.",
            key="signup_consent",
        )
        if st.form_submit_button("Créer le compte", type="primary"):
            if not consent:
                # Explicit consent is the legal basis for health data (GDPR art. 9.2.a):
                # without it there is no account, not an account that ignores the rule.
                st.error("Le consentement est nécessaire pour créer un compte.")
            else:
                create_account(email, password)
    with st.expander("Confidentialité et données personnelles"):
        st.markdown(PRIVACY)
    with st.expander("Mentions légales"):
        st.markdown(LEGAL)


def sign_out(db: Database | None = None) -> None:
    """Revoke the session, then drop it: forgetting a client is not signing out.

    Without the revocation the refresh token stays valid server-side, and the SDK's
    refresh timer keeps a thread alive on a token nobody is using any more. The cookie is
    cleared on the next run — see `write_cookie` for why it cannot be done here.
    """
    if db is not None:
        try:
            db.client.auth.sign_out()
        except Exception:  # noqa: BLE001, S110 - a dead session must not block a logout
            pass
    st.session_state.clear()
    st.session_state.forget_cookie = True
    st.rerun()


def export(store: Store) -> str:
    """The whole store as JSON: what the person entered, loadable back as-is."""
    return store.model_dump_json(indent=2)


def show_account(db: Database, store: Store) -> None:
    usage, limits, credits = db.usage_today(), db.limits(), db.credits()
    st.markdown("### Aujourd'hui")
    columns = st.columns(2)
    for column, kind, label in zip(
        columns, ("analyses", "chat_messages"), ("Analyses", "Messages de chat"), strict=True
    ):
        column.metric(label, f"{usage[kind]}/{limits.get(kind, 0)}")
        if credits.get(kind):
            column.caption(
                f"+ {credits[kind]} en crédits offerts, utilisés après le quota du jour."
            )
    st.caption(
        "Les analyses coûtent plusieurs appels à un modèle. Ces limites quotidiennes sont "
        "ce qui permet de garder le service gratuit."
    )
    st.divider()
    if st.button("Se déconnecter", key="sign_out"):
        sign_out(db)

    st.divider()
    st.markdown("### Confidentialité")
    st.markdown(PRIVACY)
    with st.expander("Mentions légales"):
        st.markdown(LEGAL)
    st.markdown("### Mes données")
    # GDPR portability: everything this account typed or was given, in a format another
    # tool can read. The shared product sheets are not in it — they belong to no account.
    st.download_button(
        "Télécharger mes données (JSON)",
        data=export(store),
        file_name=f"skincare-{datetime.now(UTC):%Y-%m-%d}.json",
        mime="application/json",
        key="export",
        help="Routines et toutes leurs versions, symptômes, profil, analyses et conversations.",
    )
    st.markdown("### Supprimer mon compte")
    st.caption("Efface définitivement le compte, les routines, les analyses et les conversations.")
    confirmed = st.checkbox("Je comprends que c'est irréversible", key="confirm_delete")
    if st.button("Supprimer mon compte", disabled=not confirmed, key="delete_account"):
        try:
            db.delete_account()
        except Exception as error:  # noqa: BLE001 - never a traceback on a destructive action
            fail("La suppression a échoué, le compte est intact. Réessaie plus tard.", error)
        else:
            sign_out(db)


def main() -> None:
    st.set_page_config(page_title="Routine skincare", page_icon="🧴", layout="wide")
    st.title("🧴 Ma routine skincare")
    jar = cookies()
    if jar is not None and not jar.ready():
        # The component answers on the next run; rendering the login form meanwhile
        # would flash it in front of someone who is still signed in.
        st.stop()

    if st.session_state.pop("forget_cookie", False):
        # A sign-out clears the session, so this flag is the only thing that survives to
        # tell this run that the cookie has to go. Nothing reruns after it.
        write_cookie(jar, "")

    db: Database | None = st.session_state.get("db")
    if db is None and jar is not None and jar.get(COOKIE):
        try:
            db = st.session_state.db = supa.restore(jar[COOKIE])
        except Exception:
            logger.info("Session du navigateur inutilisable.", exc_info=True)
            write_cookie(jar, "")
    if db is None:
        show_login()
        return
    # The refresh token rotates at every restore, so this keeps the fresh one.
    write_cookie(jar, db.refresh_token)

    try:
        store = load_store(db)
    except UnreadableStore:
        logger.exception("Données du compte illisibles.")
        st.error(
            f"Tes données n'ont pas pu être relues. Rien n'a été modifié : écris à {CONTACT} "
            "pour qu'on les récupère."
        )
        st.stop()
    except Exception:  # noqa: BLE001 - expired JWT, network, revoked account: same exit
        # This runs before the tabs exist, so a traceback here would leave no way to log
        # out and no way back: every rerun would reproduce it.
        st.session_state.pop("db", None)
        write_cookie(jar, "")
        st.warning("Session expirée, reconnecte-toi.")
        show_login()
        return
    current = store.current()
    if st.session_state.get("seeded") != current.version:
        # Only the two free-text fields need seeding; the tag editors key on the version.
        st.session_state.symptoms = store.symptoms
        st.session_state.profile = store.profile
        st.session_state.seeded = current.version

    st.caption(DISCLAIMER)
    flash = st.session_state.pop("flash", None)
    if flash:
        st.success(flash)
    routine_tab, analysis_tab, history_tab, account_tab = st.tabs(
        ["Ma routine", "Analyse", "Historique", "Mon compte"]
    )

    with routine_tab:
        st.subheader(f"Version {current.version} — {current.created_at:%d/%m/%Y}")
        st.caption(
            "Un produit par ligne. Décoche un produit pour le mettre de côté sans le "
            "perdre : il reste dans la routine mais n'est plus compté comme utilisé."
        )
        expanded = st.session_state.get("expand_all", False)
        # Toggled before the expanders are rendered, so a single click is enough.
        if st.button("Tout replier" if expanded else "Tout déplier"):
            expanded = not expanded
            st.session_state.expand_all = expanded
        # Set by « Appliquer à toute la semaine », kept until the next save.
        week = st.session_state.get("week_override") or current.days
        days: dict[str, DayRoutine] = {}
        for day in DAYS:
            routine = week.get(day, DayRoutine())
            with st.expander(DAY_LABELS[day], expanded=expanded):
                columns = st.columns(2)
                collected = {}
                for column, moment in zip(columns, MOMENTS, strict=True):
                    column.caption(MOMENT_LABELS[moment])
                    collected[moment] = edit_tags(routine, moment, current.version, day, column)
                days[day] = DayRoutine(**collected)
                if st.button(
                    "Appliquer à toute la semaine",
                    key=f"copy_{day}",
                    help="Recopie ce matin et ce soir sur les sept jours, dans les champs "
                    "ci-dessus. Rien n'est enregistré tant que tu n'as pas cliqué sur "
                    "« Enregistrer ».",
                ):
                    copy_over_the_week(days[day])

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
            version = store.save_version(days)
            save_store(db, store)
            st.session_state.pop("week_override", None)
            if version is None:
                st.info("Routine inchangée, symptômes mis à jour.")
            else:
                st.success(f"Version V{version.version} enregistrée")
                st.rerun()

    with analysis_tab:
        current = store.current()
        st.subheader(f"Version courante : V{current.version}")
        if tracing.enabled():
            st.caption("Traces envoyées à Langfuse : entrées et sorties de chaque nœud.")

        baseline = store.last_symptom_analysis()
        left, right = st.columns(2)
        left.caption(
            "**Analyser mes symptômes** — pour la routine que tu suis réellement en ce "
            "moment. C'est elle qui a produit ce que tu observes."
        )
        right.caption(
            "**Évaluer cette routine** — pour une routine que tu envisages sans l'avoir "
            "encore suivie. Elle n'a rien causé : elle est jugée sur ce qu'elle corrige "
            "du diagnostic précédent."
        )

        if supa.paused():
            st.warning("Les analyses sont momentanément suspendues. Réessaie plus tard.")
        elif not store.versions:
            st.info("Enregistre d'abord ta routine : une analyse est liée à une version.")
        else:
            diagnose = left.button("Analyser mes symptômes", type="primary", key="run_analysis")
            evaluate = right.button(
                "Évaluer cette routine",
                key="run_review",
                disabled=baseline is None,
                help=None
                if baseline
                else "Lance d'abord une analyse de tes symptômes : il faut savoir de quoi "
                "cette routine est censée te sortir.",
            )
            if baseline is not None:
                right.caption(
                    f"Point de départ : l'analyse de la V{baseline.routine_version} du "
                    f"{baseline.created_at:%d/%m/%Y}."
                )
            # Booked before the model is called: the quota exists to cap the bill, so it is
            # spent by the attempt, not by the success.
            if (diagnose or evaluate) and book(db, "analyses"):
                store.symptoms = st.session_state.get("symptoms", "")
                store.profile = st.session_state.get("profile", "")
                try:
                    with st.spinner("Analyse en cours…"):
                        analysis = run_analysis(
                            db,
                            current,
                            store.symptoms,
                            store.profile,
                            baseline=baseline if evaluate else None,
                        )
                except Exception as error:  # noqa: BLE001 - surfaced, not a traceback
                    fail("L'analyse a échoué. Réessaie dans un instant.", error)
                else:
                    store.analyses.append(analysis)
                    save_store(db, store)
                    st.success("Analyse terminée, elle apparaît ci-dessous.")

        show_chat(db, store, current)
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
                    save_store(db, store)
                    st.session_state.flash = f"Version V{version.version} enregistrée"
                    st.rerun()

            analyses = store.analyses_for(selected.version)
            if analyses:
                st.divider()
                st.markdown("### Analyses liées")
                for analysis in reversed(analyses):
                    show_analysis(analysis)
                    st.divider()

    with account_tab:
        show_account(db, store)


if __name__ == "__main__":
    main()
