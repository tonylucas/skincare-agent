"""The cache must survive re-spellings without merging two different products."""

from __future__ import annotations

from skincare import product_cache
from skincare.models import ProductInfo

SEBIACLEAR = ProductInfo(name="SEBIACLEAR Gel Moussant", key_ingredients=["acide salicylique"])


class FakeArbiter:
    """Answers the 'is it the same product?' question with a canned verdict."""

    def __init__(self, verdict: str = "") -> None:
        self.verdict = verdict
        self.prompts: list[str] = []

    def with_structured_output(self, schema):
        return _Bound(self, schema)


class _Bound:
    def __init__(self, arbiter: FakeArbiter, schema) -> None:
        self.arbiter = arbiter
        self.schema = schema

    def invoke(self, prompt: str):
        self.arbiter.prompts.append(prompt)
        return self.schema(same_as=self.arbiter.verdict)


def test_normalize_ignores_case_accents_punctuation_and_word_order():
    assert product_cache.normalize("SEBIACLEAR Gel Moussant") == product_cache.normalize(
        "gel  moussant, sébiaclear!"
    )


def test_word_order_alone_hits_the_cache_without_asking_the_model():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    arbiter = FakeArbiter()

    found = product_cache.get("gel moussant sebiaclear", llm=arbiter)

    assert found is not None
    assert found.key_ingredients == ["acide salicylique"]
    assert arbiter.prompts == []  # normalization was enough, no model call


def test_a_missing_brand_is_arbitrated_once_then_remembered():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    arbiter = FakeArbiter(verdict="SEBIACLEAR Gel Moussant")

    first = product_cache.get("gel moussant svr sebiaclear", llm=arbiter)
    second = product_cache.get("gel moussant svr sebiaclear", llm=arbiter)

    assert first is not None and second is not None
    assert len(arbiter.prompts) == 1  # the verdict was stored as an alias
    assert "gel moussant svr sebiaclear" in arbiter.prompts[0]


def test_two_formulas_of_the_same_range_never_reach_the_model():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    arbiter = FakeArbiter(verdict="SEBIACLEAR Gel Moussant")  # would wrongly say yes

    assert product_cache.get("SEBIACLEAR Crème Active", llm=arbiter) is None
    assert arbiter.prompts == []  # the brand alone is not enough to shortlist


def test_a_refused_match_is_remembered_and_not_asked_twice():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    arbiter = FakeArbiter(verdict="")  # close wording, but the model says it differs

    assert product_cache.get("SEBIACLEAR Gel Moussant Purifiant", llm=arbiter) is None
    assert product_cache.get("SEBIACLEAR Gel Moussant Purifiant", llm=arbiter) is None
    assert len(arbiter.prompts) == 1


def test_an_unrelated_product_is_never_shortlisted():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    arbiter = FakeArbiter(verdict="SEBIACLEAR Gel Moussant")

    assert product_cache.get("Avène Cicalfate crème réparatrice", llm=arbiter) is None
    assert arbiter.prompts == []  # too far apart to even reach the model


def test_get_without_a_model_never_guesses():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)

    assert product_cache.get("gel moussant svr sebiaclear") is None
    assert product_cache.get("SEBIACLEAR Gel Moussant") is not None


def test_clear_empties_products_and_aliases():
    product_cache.put("SEBIACLEAR Gel Moussant", SEBIACLEAR)
    product_cache.get("gel moussant svr sebiaclear", llm=FakeArbiter("SEBIACLEAR Gel Moussant"))

    product_cache.clear()

    assert product_cache.get("SEBIACLEAR Gel Moussant") is None
    assert product_cache.get("gel moussant svr sebiaclear", llm=FakeArbiter()) is None
