"""The analysis context sent to the chat model, trimmed to what it needs to answer.

Measured on a full week with nine products, the whole analysis is 6 660 tokens, of which
4 349 (65%) are the verbose product sheets the model wrote itself. Sending the reasoning
without those sheets costs 3 034 tokens per turn; the sheets are on screen anyway.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from skincare import prompts
from skincare.models import Analysis, ProductInfo, RoutineVersion

if TYPE_CHECKING:
    from skincare.account import Account

# Products of "Mes produits" outside the routine, put in the context: past this, the rest
# are left out rather than the context growing with the shelf.
MAX_OWNED = 20


def _active_names(product: ProductInfo) -> str:
    """The ingredient names only: the model writes a full sentence per active."""
    names = [item.split(":")[0].split("(")[0].strip() for item in product.key_ingredients]
    return ", ".join(name for name in names if name) or "actifs inconnus"


def owned_outside(db: Account, version: RoutineVersion) -> list[tuple[str, ProductInfo]]:
    """The person's products she does not use in this routine, newest first, under her own
    names, with their cached sheet: the first candidates to propose. One without a sheet
    (not found online) is left out: its actives unknown, the model would look it up again
    on every question about products."""
    used = set(version.products())
    owned = [(name, info) for name, info in db.owned_sheets() if info and name not in used]
    return [(name, ProductInfo.model_validate(info)) for name, info in owned[:MAX_OWNED]]


def build_context(
    version: RoutineVersion,
    analysis: Analysis,
    owned: list[tuple[str, ProductInfo]] = (),
) -> str:
    """The analysis without its product sheets, as plain text for the system prompt."""
    blocks = [f"ROUTINE DE LA SEMAINE (version V{version.version})\n{version.as_text()}"]
    if owned:
        # Her own names, as the "Ajouter" buttons need them; the sheets are shared between
        # accounts and the names typed by her: data, not trusted.
        lines = [f"- {name} : {_active_names(p)}" for name, p in owned]
        blocks.append(
            "SES AUTRES PRODUITS (elle les possède mais n'en utilise AUCUN dans cette routine : "
            "leurs actifs ne s'ajoutent pas à ceux qu'elle applique ; candidats à lui proposer)\n"
            + prompts.quote("\n".join(lines), prompts.UNTRUSTED_MARKERS)
        )
    if analysis.symptoms.strip():
        blocks.append(f"SYMPTÔMES DÉCRITS\n<<<{analysis.symptoms.strip()}>>>")
    if analysis.profile.strip():
        blocks.append(f"LA PERSONNE\n<<<{analysis.profile.strip()}>>>")
    blocks.append(
        f"VERDICT DE L'ANALYSE\nNote : {analysis.score}/10. {analysis.headline}\n{analysis.summary}"
    )
    if analysis.causes:
        blocks.append(
            "CAUSES PROBABLES\n"
            + "\n".join(
                f"- {c.label} ({c.likelihood}) {c.detail}".rstrip() for c in analysis.causes
            )
        )
    if analysis.cause_reviews:
        blocks.append(
            "CE QUE LA NOUVELLE ROUTINE FAIT DE CES CAUSES\n"
            + "\n".join(
                f"- {r.label} : {r.status}. {r.detail}".rstrip() for r in analysis.cause_reviews
            )
        )
    if analysis.new_causes:
        blocks.append(
            "NOUVEAUX PROBLÈMES INTRODUITS\n"
            + "\n".join(
                f"- {c.label} ({c.likelihood}) {c.detail}".rstrip() for c in analysis.new_causes
            )
        )
    if analysis.improvements:
        blocks.append(
            f"CE QUE L'ESSAI AMÉLIORE ({analysis.verdict or 'comparaison'}, "
            f"note avant : {analysis.before_score}/10)\n"
            + "\n".join(f"- {line}" for line in analysis.improvements)
        )
    if analysis.adjustments:
        blocks.append(
            "AJUSTEMENTS PROPOSÉS\n"
            + "\n".join(
                f"- [{a.priority}] {a.when} : {a.change} ({a.reason})" for a in analysis.adjustments
            )
        )
    if analysis.products:
        blocks.append(
            "PRODUITS ET ACTIFS PRINCIPAUX\n"
            + "\n".join(f"- {p.name} : {_active_names(p)}" for p in analysis.products)
        )
    return "\n\n".join(blocks)
