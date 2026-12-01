"""Every text the API sends the person, by code: the contract with the front.

The front translates by code (`errors.server.<code>` in `front/src/i18n/fr-FR.json`, the
same texts in i18next form, checked against this table by `tests/test_error_texts.py`);
the French text below rides along as the fallback, for an old client or a code it does
not know yet. A `{name}` is a parameter sent next to the code (`params`).
Once a front reads a code, it never changes meaning: a new wording keeps its code, a new
case gets a new one.
"""

FRENCH = {
    # Quotas, kill switches, request rate.
    "service_busy": "Le service gratuit a atteint sa limite du jour. Reviens demain.",
    "analysis_quota_exhausted": "Limite de {limit} analyses par jour atteinte. Reviens demain.",
    # The chat's (its front reads this code since before the analysis had its own).
    "quota_exhausted": "Limite de {limit} messages par jour atteinte. Reviens demain.",
    "analyses_paused": "Les analyses sont momentanément suspendues. Réessaie plus tard.",
    "paused": "Le chat est momentanément suspendu.",
    "rate_limited": "Trop de requêtes. Réessaie dans une minute.",
    "body_too_large": "Requête trop volumineuse.",
    # Session and account.
    "unauthenticated": "Connexion requise.",
    "session_expired": "Session expirée, reconnecte-toi.",
    "signup_required": "Crée ton compte pour poser une question.",
    "signup_required_for_analysis": "Crée ton compte pour lancer une analyse.",
    "guest_session_expired": "Session sans compte expirée : rien à reprendre.",
    "not_a_guest_session": "Seule une session sans compte se reprend.",
    "birth_date_already_set": "Ta date de naissance est déjà enregistrée.",
    "birth_date_invalid": "Cette date de naissance n’est pas valable.",
    "birth_date_required": "Indique d’abord ta date de naissance.",
    "under_18": "Réservé aux personnes de 18 ans et plus.",
    "consent_required": "Accepte d'abord le traitement de tes données de santé.",
    # Routine and products.
    "not_found": "Version introuvable.",
    "stale_routine": "Ta routine a changé entre-temps : vérifie-la avant de continuer.",
    "routine_too_long": "{max_items} produits par moment et {max_name} caractères par nom au plus.",
    "versions_per_day_exhausted": "{max} versions de routine par jour au plus. Reviens demain.",
    "only_trials_deletable": "Seul un essai se supprime : tes routines passées restent.",
    "too_many_products": "{max} produits au plus : retire-en de Mes produits pour en ajouter.",
    "product_name_empty": "Le nom du produit est vide.",
    "product_in_use": "Ce produit est encore dans ta routine ou un essai : retire-le d'abord de là.",
    # Starting or resuming an analysis.
    "stale_analysis": "Une analyse plus récente a été faite entre-temps.",
    "analysis_already_running": "Une analyse est déjà en cours.",
    "analysis_not_found": "Analyse introuvable.",
    "analysis_not_paused": "Cette analyse n'est plus en pause.",
    "products_unanswered": "Précise chaque produit avant de reprendre l'analyse.",
    "product_full_name_required": "Écris le nom complet de chaque produit, ou retire-le.",
    "no_more_renames": (
        "On a déjà cherché trois fois : retire les produits introuvables pour finir l’analyse."
    ),
    "routine_empty": "Ajoute au moins un produit actif à ta routine.",
    "analysis_too_many_products": (
        "L’analyse lit {max} produits au plus : désactive ou retire ceux en trop."
    ),
    "symptoms_required": "Décris d’abord ce que tu observes : l’analyse part de tes symptômes.",
    "symptoms_on_current_routine": "Une analyse de tes symptômes porte sur ta routine actuelle.",
    "symptoms_analysis_required": (
        "Lance d'abord une analyse de tes symptômes : il faut savoir de quoi cette "
        "routine est censée te sortir."
    ),
    "routine_unchanged": (
        "Cette routine est celle de ton analyse de départ : change au moins un produit pour "
        "la comparer."
    ),
    # A failed analysis, stored in `analysis_jobs.error` (older rows hold the French text).
    "analysis_failed": "L’analyse a échoué. Réessaie dans un instant.",
    "analysis_interrupted": "L’analyse a été interrompue. Réessaie.",
    "service_saturated": "Service saturé, réessaie dans une minute.",
    "service_unavailable": "Service indisponible. Réessaie dans un instant.",
    "input_filtered": "Ta saisie a été refusée par le filtre de contenu. Reformule-la.",
    "off_topic": "Ce que tu as décrit ne parle pas de ta peau ni de ta routine.",
    # The chat.
    "forbidden": "Cette conversation n'est pas la tienne.",
    "analysis_required": "Lance d'abord une analyse : la conversation s'appuie sur ses conclusions.",
    "invalid": "Écris ta question ({max} caractères au plus).",
    "failed": "La réponse a échoué. Réessaie dans un instant.",
    "refused": "Cette question ne peut pas être traitée. Reformule-la.",
}


def french(code: str, **params) -> str:
    """The French text of a code, its parameters filled in."""
    return FRENCH[code].format(**params)
