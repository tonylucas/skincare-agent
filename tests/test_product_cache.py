"""One sheet per product: found again whatever the spelling, never merged with another.

The names come from the real `products` table (27/09/2026), duplicates included: they are
the cases the resolution has to get right. No model is involved anywhere.
"""

from __future__ import annotations

from itertools import combinations

import pytest

from skincare import product_cache
from skincare.models import ProductInfo

SKIN1004_TONE = "ampoule brightening capsule centella madagascar skin1004 tone"
SKIN1004_PORE = "ampoule skin1004 poremizing"
CICALFATE = "Cicalfate+ Gel nettoyant assainissant Eau Thermale Avène"
CERAVE = "CeraVe Gel-Crème Hydratant Oil Control"
JOSEON = "BEAUTY OF JOSEON Relief Sun Aqua-fresh : Rice + B5 (SPF50+ PA++++)"


def sheet(name: str) -> ProductInfo:
    return ProductInfo(name=name, key_ingredients=["x"], notes=f"fiche de {name}")


@pytest.fixture
def catalog(db):
    """The cache holding one sheet per product, under the names research found."""
    for name in (
        SKIN1004_TONE,
        SKIN1004_PORE,
        CICALFATE,
        CERAVE,
        JOSEON,
        "SEBIACLEAR Gel Moussant",
    ):
        product_cache.put(db, name, sheet(name))
    return db


@pytest.mark.parametrize(
    ("typed", "found"),
    [
        ("ampoule skin1004 tone brightening", SKIN1004_TONE),  # a shorter name
        ("ampoule poremizing SKIN1004", SKIN1004_PORE),  # another word order
        ("gel nettoyant assainissant avène cicalfate+", CICALFATE),  # the brand elsewhere
        ("Cerave Gel-Crème Hydratant Oil Control Visage", CERAVE),  # a generic word more
        ("gel moussant svr sebiaclear", "SEBIACLEAR Gel Moussant"),  # the brand added
        ("sebiaclaer gel moussant", "SEBIACLEAR Gel Moussant"),  # a typo
    ],
)
def test_a_spelling_of_a_known_product_finds_its_sheet(catalog, typed, found):
    info = product_cache.get(catalog, typed)
    assert info is not None and info.name == found
    assert info.key == product_cache.normalize(found)


@pytest.mark.parametrize(
    "typed",
    [
        "ampoule skin1004 hyalu-cica",  # same range, another formula
        "SEBIACLEAR Crème Active",  # same range, another product
        "BEAUTY OF JOSEON Relief Sun Aqua-fresh",  # the SPF version is a variant
        "Cicalfate+ crème réparatrice Avène",  # same range, another product
        "gel nettoyant doux",  # generic words only: no product in particular
        "Avène",  # one word says too little
    ],
)
def test_a_different_product_is_never_given_another_ones_sheet(catalog, typed):
    assert product_cache.get(catalog, typed) is None


def test_the_two_skin1004_ampoules_stay_two_products():
    assert product_cache.same_product("ampoule skin1004 tone brightening", SKIN1004_TONE)
    assert not product_cache.same_product(SKIN1004_PORE, SKIN1004_TONE)
    assert not product_cache.same_product(SKIN1004_PORE, "ampoule skin1004 tone brightening")


def test_numbers_and_variants_never_merge():
    assert not product_cache.same_product("The Ordinary Retinol 0,2 %", "The Ordinary Retinol 1 %")
    assert not product_cache.same_product("Retinol 2 %", "Retinol 0.2 % The Ordinary")
    assert not product_cache.same_product("Anthelios SPF 30 fluide", "Anthelios SPF 50 fluide")
    assert not product_cache.same_product("Effaclar Mat", "Effaclar Mat Teinté")
    assert product_cache.same_product(
        "The Ordinary Retinol 0,2 %", "retinol 0.2 the ordinary squalane"
    )


def test_a_research_stores_one_sheet_and_keeps_the_typed_name_as_an_alias(db):
    stored = product_cache.put(db, "gel nettoyant assainissant avène cicalfate+", sheet(CICALFATE))

    assert list(db.products) == [product_cache.normalize(CICALFATE)]
    assert stored.key == product_cache.normalize(CICALFATE)
    assert product_cache.get(db, "gel nettoyant assainissant avène cicalfate+").name == CICALFATE


def test_a_research_survives_a_failed_cache_write(db, monkeypatch):
    # The real adapter swallows write errors (supa._fill_cache): nothing is stored.
    monkeypatch.setattr(db, "add_product", lambda *args: None)

    stored = product_cache.put(db, "cicalfate", sheet(CICALFATE))

    assert stored.name == CICALFATE and stored.notes == f"fiche de {CICALFATE}"
    assert stored.key == ""  # no sheet to link Mes produits to (foreign key)


def test_a_research_that_finds_a_known_product_reuses_its_sheet(catalog):
    before = dict(catalog.products)
    # A spelling nothing resolved (the brand misspelled, too short to fuzz); the research
    # then found the known product, under a slightly different name.
    typed = "ampoule tone skin1400"
    assert product_cache.get(catalog, typed) is None
    stored = product_cache.put(
        catalog, typed, sheet("SKIN1004 Madagascar Centella Tone Brightening Ampoule")
    )

    assert catalog.products == before  # no second sheet
    assert stored.name == SKIN1004_TONE and stored.notes == f"fiche de {SKIN1004_TONE}"
    assert product_cache.get(catalog, typed).name == SKIN1004_TONE  # next time, no research


def test_an_old_duplicate_resolves_to_its_shortest_sheet(db):
    # Two sheets of one product, as the table holds today: no migration, still one answer.
    for name in (CERAVE, "Cerave Gel-Crème Hydratant Oil Control Visage"):
        db.add_product(product_cache.normalize(name), name, sheet(name).model_dump())
    assert product_cache.get(db, "cerave gel creme oil control").name == CERAVE


def test_two_different_candidates_resolve_to_none(db):
    for name in ("Retinol 0.2 % The Ordinary", "Retinol 0.2 % Paula's Choice"):
        product_cache.put(db, name, sheet(name))
    assert product_cache.get(db, "retinol 0,2") is None  # which one? research decides


def test_an_old_self_alias_is_not_a_sheet(db):
    db.add_alias("gel moussant svr", "gel moussant svr")  # how misses used to be remembered
    assert product_cache.get(db, "gel moussant svr") is None


# The whole `products` table as it stood on 27/09/2026, duplicates and all.
REAL_TABLE = [
    "adapalene",
    "ampoule skin1004 poremizing",
    "ampoule skin1004 tone brightening",
    "BEAUTY OF JOSEON Relief Sun Aqua-Fresh",
    "BEAUTY OF JOSEON Relief Sun Aqua-fresh : Rice + B5 (SPF50+ PA++++)",
    "CeraVe Gel-Crème Hydratant Oil Control",
    "Cerave Gel-Crème Hydratant Oil Control Visage",
    "Cicalfate+ Gel nettoyant assainissant Eau Thermale Avène",
    "effaclar mat",
    "gel moussant SVR sebiaclear",
    "gel nettoyant assainissant avène cicalfate+",
    "Gel nettoyant doux",
    "La Roche-Posay Effaclar Mat",
    "La Roche-Posay Toleriane Dermallergo Crème Nuit",
    "Rétinol 0,2 %",
    "Serozinc",
    "SKIN1004 Madagascar Centella Poremizing Fresh Ampoule",
    "SKIN1004 Madagascar Centella Tone Brightening Capsule Ampoule",
    "svr sebiaclear mat+pores",
    "Toléderm CONTROL SOIN YEUX Uriage",
    "Toleriane Dermallergo Crème Nuit",
]


def test_the_real_table_pairs_exactly_its_duplicates():
    pairs = {
        frozenset((a, b))
        for a, b in combinations(REAL_TABLE, 2)
        if product_cache.same_product(a, b)
    }
    assert pairs == {
        frozenset(
            ("ampoule skin1004 poremizing", "SKIN1004 Madagascar Centella Poremizing Fresh Ampoule")
        ),
        frozenset(
            (
                "ampoule skin1004 tone brightening",
                "SKIN1004 Madagascar Centella Tone Brightening Capsule Ampoule",
            )
        ),
        frozenset(
            (
                "CeraVe Gel-Crème Hydratant Oil Control",
                "Cerave Gel-Crème Hydratant Oil Control Visage",
            )
        ),
        frozenset(
            (
                "Cicalfate+ Gel nettoyant assainissant Eau Thermale Avène",
                "gel nettoyant assainissant avène cicalfate+",
            )
        ),
        frozenset(("effaclar mat", "La Roche-Posay Effaclar Mat")),
        frozenset(
            ("La Roche-Posay Toleriane Dermallergo Crème Nuit", "Toleriane Dermallergo Crème Nuit")
        ),
        # Not paired, on purpose: the two Sebiaclear (gel vs mat+pores) and the two
        # SKIN1004 ampoules are different products; the two Beauty of Joseon differ by an
        # SPF the short name leaves out, and a doubt never merges.
    }
