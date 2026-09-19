import pytest


@pytest.fixture(autouse=True)
def isolated_product_cache(tmp_path, monkeypatch):
    """Keep every test away from the developer's own products.sqlite."""
    monkeypatch.setenv("SKINCARE_CACHE_DB", str(tmp_path / "products.sqlite"))
