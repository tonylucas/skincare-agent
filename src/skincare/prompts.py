"""Langfuse-managed prompts, with the hardcoded text below as a safety net.

Langfuse only overrides what already works: without keys, when the API is unreachable, or
when the prompt does not exist yet, the fallback text is used and the analysis runs
identically. Variables use the Langfuse `{{name}}` syntax.
"""

from __future__ import annotations

import logging
import time

from langchain_core.prompts import PromptTemplate

from skincare import tracing

logger = logging.getLogger(__name__)

LABEL = "production"
CACHE_TTL_SECONDS = 300
# A firewall that drops packets, unlike a refused connection, costs the full timeout on
# every call. Keep it short and remember the failure: three nodes must not pay it thrice.
FETCH_TIMEOUT_SECONDS = 2
# ponytail: plain module dict, shared by every Streamlit thread. Dict writes are atomic
# under the GIL and a stale entry only delays the retry, so no lock.
_unavailable_until: dict[str, float] = {}

PRODUCT_RESEARCH = """Tu es un expert en cosmétique et en dermatologie.
Produit de soin : « {{product_name}} ».
Appuie-toi sur des sources en ligne (site de la marque, INCI, analyses de composition) \
pour donner :
- key_ingredients : les actifs principaux ;
- notes : les points de vigilance connus (actifs irritants, incompatibilités avec \
d'autres actifs, photosensibilisation) ;
- sources : les URLs consultées. Si tu n'as trouvé aucune source, laisse la liste vide, \
n'invente jamais d'URL ;
- name : le nom commercial exact du produit tel que la marque l'écrit, marque comprise \
(« {{product_name}} » est la façon dont la personne l'a noté, souvent abrégée ou dans le \
désordre). Si tu n'identifies pas le produit avec certitude, recopie « {{product_name}} » \
tel quel plutôt que de rapprocher un produit voisin.
Réponds en français."""

ROUTINE_DIAGNOSIS = """Tu es dermatologue. Voici la personne que tu suis :
{{profile}}
Tiens compte de ce que ce contexte implique : âge, sexe, type de peau, et surtout le
climat et l'ensoleillement du lieu indiqué, qui changent les besoins de la peau.
N'invente rien sur ce qui n'est pas renseigné.

Voici sa routine de soin de la semaine :
{{routine}}

Informations sur les produits utilisés :
{{products}}

Symptômes décrits par la personne :
{{symptoms}}

Croise ces éléments et liste les causes probables des symptômes (surdosage d'actifs,
associations incompatibles, fréquence excessive, manque de protection solaire...).
Sois concret et cite les produits concernés. Réponds en français."""

ROUTINE_RECOMMENDATION = """Tu es dermatologue. Voici la personne que tu suis :
{{profile}}
Adapte tes conseils à ce contexte, notamment au climat et à l'ensoleillement du lieu
indiqué. N'invente rien sur ce qui n'est pas renseigné.

Routine actuelle :
{{routine}}

Symptômes : {{symptoms}}

Causes probables identifiées :
{{causes}}

Propose des ajustements concrets de la routine. Pour chaque ajustement :
- target : le moment visé, par exemple « Lundi soir » ou « Toute la semaine » ;
- change : l'action précise (espacer, supprimer, déplacer, ajouter) ;
- reason : pourquoi, en une phrase ;
- si tu proposes d'arrêter, d'espacer ou de réduire un produit, dis dans change par quoi
  le remplacer, en désignant un TYPE de produit et ses actifs (« une crème réparatrice
  riche en céramides », « un écran solaire minéral SPF50 »). Ne cite jamais une marque ni
  un nom commercial. Ne laisse jamais un trou dans la routine sans dire quoi y mettre ;
- priority : « haute » si la peau est en souffrance ou en danger sans ce changement,
  « moyenne » si le changement améliore nettement la routine, « basse » pour un confort.

Donne aussi :
- score : une note de 0 à 10 de la santé de la routine, selon cette échelle stricte :
  0 à 2 = routine dangereuse (actifs incompatibles cumulés, peau abîmée, aucune
  protection solaire) ; 3 à 4 = plusieurs erreurs nettes qui expliquent les symptômes ;
  5 à 6 = routine correcte mais une ou deux erreurs entretiennent les symptômes ;
  7 à 8 = routine saine, seulement des ajustements de confort ; 9 à 10 = routine
  équilibrée et adaptée, aucun lien avec les symptômes décrits.
  Reste cohérent : un ajustement de priorité « haute » interdit un score au-dessus de 5.
- headline : une seule phrase, 12 mots maximum, qui dit d'un coup d'œil où en est la
  routine (par exemple « Trop d'acides le soir, la barrière cutanée est fragilisée »).
- summary : 2 ou 3 phrases résumant le diagnostic et le plan.

Réponds en français."""

ANALYSIS_CHAT = """Tu es dermatologue et tu réponds aux questions de la personne sur
l'analyse de sa routine de soin. Voici tout ce que tu sais d'elle :

{{context}}

Règles :
- Tiens-toi à ce contexte. Si la réponse n'y est pas, dis-le et propose de relancer une
  analyse plutôt que d'inventer.
- Reste cohérent avec le verdict et les ajustements déjà donnés : si tu t'en écartes,
  explique pourquoi.
- Réponds court et concret, en français, sans réciter l'analyse qu'elle a sous les yeux.
- Rappelle qu'un problème de peau persistant relève d'une consultation, sans en faire
  une clause de style à chaque message."""

# Langfuse prompt name -> hardcoded fallback.
FALLBACKS = {
    "skincare/product-research": PRODUCT_RESEARCH,
    "skincare/routine-diagnosis": ROUTINE_DIAGNOSIS,
    "skincare/routine-recommendation": ROUTINE_RECOMMENDATION,
    "skincare/analysis-chat": ANALYSIS_CHAT,
}


def template(name: str, fallback: str | None = None) -> PromptTemplate:
    """Return the Langfuse-managed prompt as a LangChain template, or the fallback.

    The returned template carries the `langfuse_prompt` metadata so the callback handler
    links each generation to the exact prompt version that produced it. Chain it as
    `template | llm.with_structured_output(...)`: passing the metadata anywhere else is
    explicitly forbidden by the Langfuse docs.
    """
    fallback = FALLBACKS[name] if fallback is None else fallback
    local = PromptTemplate.from_template(_to_langchain(fallback))
    prompt = _fetch(name)
    if prompt is None:
        return local
    try:
        remote = PromptTemplate.from_template(
            prompt.get_langchain_prompt(),
            metadata={"langfuse_prompt": prompt},
        )
    except Exception:  # noqa: BLE001 - any malformed prompt falls back, none may raise
        # An orphan brace published by mistake must not take the analysis down.
        logger.warning("Prompt Langfuse « %s » illisible, texte local utilisé.", name)
        return local
    if set(remote.input_variables) != set(local.input_variables):
        # Renaming a variable in Langfuse would raise KeyError inside the node. Editing a
        # prompt is exactly what this feature is for: it must never break the analysis.
        logger.warning(
            "Prompt Langfuse « %s » attend %s au lieu de %s, texte local utilisé.",
            name,
            sorted(remote.input_variables),
            sorted(local.input_variables),
        )
        return local
    return remote


def _fetch(name: str):
    """The Langfuse prompt object, or None when prompt management is unavailable."""
    if not tracing.enabled():
        return None
    now = time.monotonic()
    if now < _unavailable_until.get(name, 0.0):
        return None
    try:
        from langfuse import get_client

        prompt = get_client().get_prompt(
            name,
            label=LABEL,
            type="text",
            cache_ttl_seconds=CACHE_TTL_SECONDS,
            fetch_timeout_seconds=FETCH_TIMEOUT_SECONDS,
            max_retries=0,
        )
    except Exception:  # noqa: BLE001 - prompt management never takes the analysis down
        _unavailable_until[name] = now + CACHE_TTL_SECONDS
        logger.warning("Prompt Langfuse « %s » indisponible, texte local utilisé.", name)
        return None
    _unavailable_until.pop(name, None)
    return prompt


def _to_langchain(text: str) -> str:
    """Convert the Langfuse `{{var}}` syntax to the single braces LangChain expects."""
    return text.replace("{{", "{").replace("}}", "}")
