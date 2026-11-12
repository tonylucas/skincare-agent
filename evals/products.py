"""The product research on the `skincare/produits` dataset of Langfuse.

`make eval-produits`: names as people type them, researched online by the research model
(RESEARCH_MODEL), each sheet checked against what the item expects. The analysis eval
(`evals/run.py`) freezes the sheets, so this is the only measure of the research. A wrong
sheet lands in the cache every account shares: the checks here are strict, no judge.

`make eval-seed` uploads the cases below. Item format:
- input: `name`, as typed;
- expected_output: `category`, the accepted ones (`soin`, `ambigu`, `introuvable`); for a
  `soin`, `name` (words the sheet's name must hold) and `ingredients` (groups of words,
  one of each group in its key ingredients). Accents and case are ignored.
"""

from __future__ import annotations

import asyncio
import sys

from langfuse import Evaluation, RegressionError

from evals.run import MIN_PASS_RATE, fold, langfuse
from skincare import tracing
from skincare.agent import research_product
from skincare.llm import get_models
from skincare.models import PendingProduct
from skincare.models.common import utc_now
from tests.conftest import FakeDatabase

DATASET = "skincare/produits"
SOIN = ["soin"]
UNCLEAR = ["ambigu", "introuvable"]

CASES = {
    # La Roche-Posay sells the Baume B5 and the reformulated B5+ side by side: naming one,
    # or asking which, are both right.
    "cicaplast": ("cicaplast baume b5", ["soin", "ambigu"], ["cicaplast"], [["panthenol", "b5"]]),
    "niacinamide-ordinary": (
        "the ordinary niacinamide 10% zinc",
        SOIN,
        ["niacinamide"],
        [["niacinamide"], ["zinc"]],
    ),
    "bha-paulas-choice": (
        "paula's choice skin perfecting 2% bha liquid exfoliant",
        SOIN,
        ["paula"],
        [["salicyl"]],
    ),
    # CeraVe sells several "crèmes hydratantes": naming one, or asking which, are both right.
    "cerave-creme": (
        "cerave crème hydratante",
        ["soin", "ambigu"],
        ["cerave"],
        [["ceramide"], ["hyaluron"]],
    ),
    "retinol-ordinary": (
        "the ordinary retinol 0.5 squalane",
        SOIN,
        ["retinol"],
        [["retinol"], ["squalane"]],
    ),
    "sensibio": ("bioderma sensibio h2o", SOIN, ["sensibio"], [["micell"]]),
    "ce-ferulic": (
        "skinceuticals ce ferulic",
        SOIN,
        ["ferulic"],
        [["ascorbi", "vitamine c", "vitamin c"], ["ferul"]],
    ),
    # Reformulated around C+-Restore: the older sucralfate and copper-zinc both count.
    "cicalfate": (
        "avene cicalfate+ creme",
        SOIN,
        ["cicalfate"],
        [["sucralfate", "cuivre", "zinc", "restore", "aquaphilus"]],
    ),
    "glycolic-ordinary": ("ordinary glycolic acid 7", SOIN, ["glycol"], [["glycoli"]]),
    "effaclar-duo": (
        "effaclar duo+ la roche posay",
        SOIN,
        ["effaclar"],
        [["niacinamide", "salicyl", "lha", "zinc", "procerad"]],
    ),
    "marque-seule": ("la roche posay", UNCLEAR, [], []),
    "gamme-seule": ("sérum the ordinary", UNCLEAR, [], []),
    "creme-nivea": ("crème nivea", UNCLEAR, [], []),
    "invente": ("sérum zorblax hydra-quantum 3000", UNCLEAR, [], []),
    "vague": ("la crème de mamie", UNCLEAR, [], []),
}


def research(item) -> dict:
    """One name researched on an empty cache: the web search always runs."""
    # Its callbacks nest the model call under the item's trace.
    config = {"callbacks": tracing.callbacks(), "run_name": "recherche-produit"}
    info = research_product(get_models().research, FakeDatabase(), item.input["name"], config)
    if isinstance(info, PendingProduct):
        return {"category": info.category, "name": info.name}
    return info.model_dump(mode="json", include={"category", "name", "key_ingredients", "sources"})


async def task(*, item, **_) -> dict:
    # In a thread: the SDK runs a sync task inline, the items one after the other.
    return await asyncio.to_thread(research, item)


def sheet(*, output, expected_output, **_) -> Evaluation:
    """Right category; for a sheet, the right product, its key ingredients and sources."""
    expected = expected_output or {}
    misses = []
    if output["category"] not in expected.get("category", SOIN):
        misses.append(f"catégorie « {output['category']} »")
    if output["category"] == "soin":
        name = fold(output["name"])
        misses += [
            f"« {w} » absent du nom" for w in expected.get("name", []) if fold(w) not in name
        ]
        actives = fold(" ".join(output.get("key_ingredients", [])))
        misses += [
            f"aucun de {group}"
            for group in expected.get("ingredients", [])
            if not any(fold(w) in actives for w in group)
        ]
        if not any(s.startswith("http") for s in output.get("sources", [])):
            misses.append("aucune source")
    return Evaluation(name="sheet", value=not misses, comment="; ".join(misses) or None)


def pass_rate(*, item_results, **_) -> Evaluation:
    passed = [all(e.value for e in r.evaluations if e.name == "sheet") for r in item_results]
    return Evaluation(name="pass_rate", value=sum(passed) / max(len(passed), 1))


def seed() -> None:
    client = langfuse()
    client.create_dataset(
        name=DATASET, description="Noms de produits tapés, joués par make eval-produits."
    )
    for case, (name, category, words, ingredients) in CASES.items():
        client.create_dataset_item(
            dataset_name=DATASET,
            id=f"produits-{case}",
            input={"name": name},
            expected_output={"category": category, "name": words, "ingredients": ingredients},
        )
    client.flush()
    print(f"{len(CASES)} cas envoyés dans {DATASET}.")


def main() -> None:
    model = get_models().research.model_name
    result = (
        langfuse()
        .get_dataset(DATASET)
        .run_experiment(
            name="produits",
            run_name=f"{model} {utc_now():%Y-%m-%d %H:%M:%S}",
            task=task,
            evaluators=[sheet],
            run_evaluators=[pass_rate],
            max_concurrency=6,  # ~11k tokens of pages each: stay under the TPM quota
            metadata={"research_model": model},
        )
    )
    tracing.flush()
    print(result.format())  # each item's detail is in Langfuse
    rate = next(e.value for e in result.run_evaluations if e.name == "pass_rate")
    if rate < MIN_PASS_RATE:
        raise RegressionError(
            result=result, metric="pass_rate", value=rate, threshold=MIN_PASS_RATE
        )


if __name__ == "__main__":
    seed() if sys.argv[1:] == ["seed"] else main()
