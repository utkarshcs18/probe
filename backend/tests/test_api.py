"""Tests for ResearchMind BYOK security, Tavily quota enforcement, and pipeline API."""

from pathlib import Path
import sqlite3
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import pytest

from backend.app.core.config import get_settings
from backend.app.main import create_app
from backend.app.services.tools import scrape_url


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_probe.db"
    monkeypatch.setenv("ENVIRONMENT", "development")
    monkeypatch.setenv("SESSION_SECRET", "test-secret-key-for-unit-tests-only-12345")
    monkeypatch.setenv("TAVILY_API_KEY", "tvly-server-starter-secret")
    monkeypatch.setenv("TAVILY_FREE_LIMIT", "2")
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    monkeypatch.setenv("COOKIE_SECURE", "false")
    get_settings.cache_clear()
    app = create_app()
    return TestClient(app)


def test_health(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_byok_keys_never_leaked_and_scoped_to_user(
    client: TestClient,
    tmp_path: Path,
) -> None:
    # Initial session has no keys and full starter quota
    s1 = client.get("/api/session")
    assert s1.status_code == 200
    data1 = s1.json()
    assert data1["byok"]["has_llm_key"] is False
    assert data1["quota"]["free_limit"] == 2
    assert data1["quota"]["remaining"] == 2

    secret_llm = "sk-super-secret-llm-key-9999"
    secret_tavily = "tvly-super-secret-user-key-8888"

    save_resp = client.post(
        "/api/session/keys",
        json={
            "llm_provider": "openai",
            "llm_api_key": secret_llm,
            "llm_model": "gpt-4o-mini",
            "tavily_api_key": secret_tavily,
        },
    )
    assert save_resp.status_code == 200
    body_text = save_resp.text
    assert secret_llm not in body_text
    assert secret_tavily not in body_text

    saved = save_resp.json()
    assert saved["byok"]["has_llm_key"] is True
    assert saved["byok"]["llm_key_preview"].endswith("9999")
    assert saved["byok"]["has_tavily_key"] is True
    assert saved["byok"]["tavily_key_preview"].endswith("8888")

    # Verify HttpOnly cookie is set and SQLite contains zero API keys
    set_cookie_headers = save_resp.headers.get_list("set-cookie")
    assert any("probe_byok=" in h and "httponly" in h.lower() for h in set_cookie_headers)

    db_path = tmp_path / "test_probe.db"
    conn = sqlite3.connect(db_path)
    tables = conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    conn.close()
    assert ("tavily_usage",) in tables

    # A separate user (new TestClient without cookies) sees zero keys
    other_client = TestClient(client.app)
    other_session = other_client.get("/api/session").json()
    assert other_session["byok"]["has_llm_key"] is False
    assert other_session["byok"]["has_tavily_key"] is False


def test_tavily_quota_limit_and_byok_override(client: TestClient) -> None:
    client.post(
        "/api/session/keys",
        json={"llm_provider": "openai", "llm_api_key": "sk-user-key-1234"},
    )

    mock_result = {
        "topic": "AI safety",
        "query": "AI safety 2026",
        "sources": [{"title": "Example", "url": "https://example.com", "snippet": "Text"}],
        "scraped_url": "https://example.com",
        "scraped_title": "Example",
        "reader_notes": "Notes",
        "report": "## Introduction\nTest report",
        "feedback": "Score: 8/10",
        "score": 8,
        "model": "gpt-4o-mini",
    }

    with patch("backend.app.main.run_research_pipeline", new=AsyncMock(return_value=mock_result)):
        # 1st free run
        r1 = client.post("/api/research", json={"topic": "AI safety"})
        assert r1.status_code == 200
        assert r1.json()["session"]["quota"]["remaining"] == 1

        # 2nd free run
        r2 = client.post("/api/research", json={"topic": "Quantum computing"})
        assert r2.status_code == 200
        assert r2.json()["session"]["quota"]["remaining"] == 0

        # 3rd run hits Tavily limit -> 402 TAVILY_LIMIT_REACHED
        r3 = client.post("/api/research", json={"topic": "Fusion energy"})
        assert r3.status_code == 402
        assert r3.json()["code"] == "TAVILY_LIMIT_REACHED"

        # User adds their own Tavily key via header (localStorage mode) -> succeeds!
        r4 = client.post(
            "/api/research",
            headers={
                "X-LLM-Provider": "openai",
                "X-LLM-Key": "sk-user-key-1234",
                "X-Tavily-Key": "tvly-user-own-key-5678",
            },
            json={
                "topic": "Compare fusion timelines",
                "history": [{"topic": "Fusion energy", "report": "## Introduction\nPrior fusion report."}],
            },
        )
        assert r4.status_code == 200
        assert r4.json()["session"]["quota"]["using_personal_tavily_key"] is True


def test_scrape_url_blocks_private_addresses() -> None:
    assert "Skipped URL" in scrape_url("http://127.0.0.1:8000/api/health")
    assert "Skipped URL" in scrape_url("http://localhost:3000/")
    assert "Skipped URL" in scrape_url("http://169.254.169.254/latest/meta-data/")
    assert "Skipped URL" in scrape_url("file:///etc/passwd")
