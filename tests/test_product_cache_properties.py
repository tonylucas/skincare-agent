"""Properties of the product name matching, checked on generated names.

The example tests (test_product_cache.py) hold the real duplicates; these hold the rules
that must stay true for any spelling.
"""

from __future__ import annotations

import unicodedata
from random import Random

from hypothesis import example, given
from hypothesis import strategies as st

from skincare.product_cache import (
    GENERIC_WORDS,
    VARIANT_WORDS,
    comparable_words,
    normalize,
    same_product,
)

# Words product names are made of: real ones, so matching and variants actually happen,
# plus random ones for typos and unknown names.
VOCABULARY = sorted(GENERIC_WORDS | VARIANT_WORDS) + [
    "cerave", "avene", "cicalfate", "sebiaclear", "skin1004", "centella", "spf", "50",
    "0,2", "0.2", "B5", "Crème", "Hydratante", "Sérum", "Éclat", "niacinamide",
]  # fmt: skip
# Product ranges within a brand (Sebiaclear is a range of SVR), the words typos hit.
RANGES = ["sebiaclear", "cicalfate", "toleriane", "effaclar", "cicaplast"]


@st.composite
def misspelled_ranges(draw: st.DrawFn) -> str:
    """A range name with one letter changed: close enough for the fuzzy word match."""
    range_name = draw(st.sampled_from(RANGES))
    at = draw(st.integers(0, len(range_name) - 1))
    letter = draw(st.sampled_from("abcdefghijklmnopqrstuvwxyz"))
    return range_name[:at] + letter + range_name[at + 1 :]


word = st.one_of(
    st.sampled_from(VOCABULARY + RANGES),
    misspelled_ranges(),
    st.text(alphabet="abcdefghijklmnopqrstuvwxyzéèàçôï0123456789", min_size=1, max_size=10),
)
name = st.lists(word, min_size=1, max_size=6).map(" ".join)
separator = st.sampled_from([" ", "  ", " - ", ", ", " : ", " + "])


@given(st.text())
def test_normalizing_twice_changes_nothing(text: str) -> None:
    assert normalize(normalize(text)) == normalize(text)


@given(st.lists(word, min_size=1, max_size=6), st.randoms(), separator)
def test_normalize_ignores_word_order_and_punctuation(
    words: list[str], random: Random, sep: str
) -> None:
    shuffled = words[:]
    random.shuffle(shuffled)
    assert normalize(" ".join(words)) == normalize(sep.join(shuffled))


@given(name, name)
@example("ampoule 0 eiaclear", "0 aclear eiacle")
def test_same_product_ignores_argument_order(a: str, b: str) -> None:
    assert same_product(a, b) == same_product(b, a)


@given(name)
def test_a_name_matches_itself_unless_too_vague(a: str) -> None:
    words = comparable_words(a)
    assert same_product(a, a) == (len(words) >= 2 and not words <= GENERIC_WORDS)


@given(name, name)
def test_same_product_ignores_case_and_accents(a: str, b: str) -> None:
    plain = unicodedata.normalize("NFKD", b)
    plain = "".join(char for char in plain if not unicodedata.combining(char))
    assert same_product(a, b) == same_product(a.upper(), plain)
