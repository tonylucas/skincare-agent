"""The chat model's settings that depend on the account."""

from __future__ import annotations

import pytest

from skincare.llm import search_country


@pytest.mark.parametrize(
    ("language", "country"), [("fr-FR", "FR"), ("en-US", "US"), ("pt-BR", "BR")]
)
def test_the_search_country_is_the_languages_region(language: str, country: str):
    assert search_country(language) == country
