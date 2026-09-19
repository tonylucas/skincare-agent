import pytest


@pytest.fixture(autouse=True)
def isolated_product_cache(tmp_path, monkeypatch):
    """Keep every test away from the developer's own products.sqlite."""
    monkeypatch.setenv("SKINCARE_CACHE_DB", str(tmp_path / "products.sqlite"))


@pytest.fixture(autouse=True)
def tracing_off(monkeypatch):
    """Empty (not absent): load_dotenv() only fills variables that are missing, so this
    keeps a developer's real .env keys from sending test runs to Langfuse."""
    monkeypatch.setenv("LANGFUSE_PUBLIC_KEY", "")
    monkeypatch.setenv("LANGFUSE_SECRET_KEY", "")
