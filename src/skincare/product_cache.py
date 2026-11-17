"""Cache of the product research: one sheet per product, found again whatever the spelling.

Shared by every user on purpose: one online search per product for the whole user base is
the single biggest cost lever. The flip side is that a wrong match written by one user is
read by all, so a doubtful name never merges: it costs one research instead.

Resolution needs no model (docs/PRODUITS.md): the exact normalized key, then an alias,
then `same_product` over the known names. Every spelling that led to a sheet is kept as an
alias of it; the sheet itself is stored once, under the name the research found.
"""

from __future__ import annotations

import re
import unicodedata
from itertools import combinations
from typing import TYPE_CHECKING

from rapidfuzz import fuzz

from skincare.models import ProductInfo

if TYPE_CHECKING:
    from skincare.account import Account

# Words that say nothing of which product it is: a name made only of them matches nothing.
GENERIC = frozenset(
    [
        "gel",
        "creme",
        "cream",
        "serum",
        "ampoule",
        "huile",
        "oil",
        "lotion",
        "soin",
        "eau",
        "water",
        "masque",
        "mask",
        "baume",
        "balm",
        "lait",
        "milk",
        "fluide",
        "fluid",
        "hydratant",
        "hydratante",
        "moisturizer",
        "moisturizing",
        "nettoyant",
        "nettoyante",
        "cleanser",
        "cleansing",
        "moussant",
        "moussante",
        "mousse",
        "foam",
        "visage",
        "face",
        "doux",
        "douce",
        "gentle",
        "demaquillant",
        "demaquillante",
        "micellaire",
        "micellar",
        "tonique",
        "toner",
        "essence",
        "ecran",
        "solaire",
        "sun",
        "sunscreen",
        "protection",
        "exfoliant",
        "peeling",
        "contour",
    ]
)
# Words that make a variant of the same range: on one side only, two different products.
DISTINCTIVE = frozenset(
    [
        "teinte",
        "teintee",
        "tinted",
        "riche",
        "rich",
        "legere",
        "light",
        "intense",
        "forte",
        "strong",
        "nuit",
        "night",
        "jour",
        "day",
        "yeux",
        "eye",
        "eyes",
        "corps",
        "body",
        "mains",
        "hand",
        "hands",
        "levres",
        "lip",
        "lips",
        "mineral",
        "minerale",
        "enfant",
        "enfants",
        "kids",
        "bebe",
        "baby",
        "homme",
        "men",
    ]
)
STOPWORDS = frozenset(
    [
        "de",
        "du",
        "des",
        "la",
        "le",
        "les",
        "l",
        "d",
        "et",
        "a",
        "au",
        "aux",
        "en",
        "the",
        "of",
        "and",
        "for",
        "pour",
        "with",
        "avec",
    ]
)
# A typo is tolerated on words this long, never on short words or numbers.
FUZZY_MIN_LENGTH = 5
FUZZY_MIN_RATIO = 85


def _plain(name: str) -> str:
    text = unicodedata.normalize("NFKD", name.lower())
    return "".join(char for char in text if not unicodedata.combining(char))


def normalize(name: str) -> str:
    """Lowercase, accent-free, punctuation-free, token-sorted key.

    Sorting the tokens makes the key insensitive to word order, which already catches
    "Gel moussant Sebiaclear" vs "Sebiaclear gel moussant" without any similarity pass.
    """
    return " ".join(sorted(re.findall(r"[a-z0-9]+", _plain(name))))


def tokens(name: str) -> set[str]:
    """The words compared by `same_product`: decimals kept ("0,2" = "0.2"), "SPF 50" joined
    into "spf50", stop words dropped."""
    text = re.sub(r"(\d)[.,](\d)", r"\1.\2", _plain(name))
    words = re.findall(r"\d+(?:\.\d+)?|[a-z0-9]+", text)
    joined: list[str] = []
    for word in words:
        if joined and joined[-1] == "spf" and word[0].isdigit():
            joined[-1] = "spf" + word
        else:
            joined.append(word)
    return {word for word in joined if word not in STOPWORDS}


def _same_word(a: str, b: str) -> bool:
    if a == b:
        return True
    long_words = min(len(a), len(b)) >= FUZZY_MIN_LENGTH and (a + b).isalpha()
    return long_words and fuzz.ratio(a, b) >= FUZZY_MIN_RATIO


def same_product(a: str, b: str) -> bool:
    """Whether two names are the same product: every word of the shorter one is in the
    longer one, it says enough, and the longer one adds nothing that makes a variant.

    Two words of one name can both fuzzily match a single word of the other ("aclear" and
    "eiacle" in "eiaclear"), so with as many words on each side the check runs both ways:
    otherwise the answer would depend on the argument order and let a wrong merge through.
    """
    short, long = sorted((tokens(a), tokens(b)), key=len)
    if len(short) < 2 or short <= GENERIC:
        return False
    return _covers(short, long) and (len(short) < len(long) or _covers(long, short))


def _covers(short: set[str], long: set[str]) -> bool:
    if not all(any(_same_word(word, other) for other in long) for word in short):
        return False
    extra = [word for word in long if not any(_same_word(word, other) for other in short)]
    return not any(word in DISTINCTIVE or any(c.isdigit() for c in word) for word in extra)


def resolve(db: Account, name: str, catalog: list[tuple[str, str]] | None = None) -> str | None:
    """The key of the sheet this name refers to, or None. `catalog` is `db.product_names()`,
    passed in to resolve many names with one read."""
    key = normalize(name)
    if not key:
        return None
    if db.product(key) is not None:
        return key
    alias = db.alias(key)
    # An alias to itself was the old way of remembering "no match": it is not a sheet.
    if alias and alias != key and db.product(alias) is not None:
        return alias
    matches = [
        (k, label) for k, label in (catalog or db.product_names()) if same_product(name, label)
    ]
    # Several sheets that are all one product are an old duplicate: the shortest name wins.
    if len(matches) > 1 and not all(
        same_product(a, b) for (_, a), (_, b) in combinations(matches, 2)
    ):
        return None
    return min(matches, key=lambda m: len(m[1]))[0] if matches else None


def get(db: Account, name: str) -> ProductInfo | None:
    """The cached research for this product, whatever its spelling, with its `key`."""
    key = resolve(db, name)
    info = db.product(key) if key else None
    return ProductInfo.model_validate({**info, "key": key}) if info else None


def put(db: Account, entered: str, info: ProductInfo) -> ProductInfo:
    """Store a research once: under the sheet it turns out to be, if one exists, else as a
    new sheet under the name found. Returns the stored sheet, with its `key`, or the research
    as is (no `key`) when the cache write failed: the analysis goes on without the cache."""
    key = resolve(db, info.name) or normalize(info.name)
    if not key:
        return info
    db.add_product(key, info.name, info.model_dump(mode="json", exclude={"entered_name", "key"}))
    for spelling in {normalize(entered), normalize(info.name)} - {key, ""}:
        db.add_alias(spelling, key)
    stored = db.product(key)
    return ProductInfo.model_validate({**stored, "key": key}) if stored else info
