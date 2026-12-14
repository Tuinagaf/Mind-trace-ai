"""Tests verifying production readiness: CIDR trusted proxies, startup_checks, and prod compose hygiene."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

from starlette.requests import Request

from app.core.config import Settings
from app.core.rate_limit import get_client_ip
from app.core.startup_checks import validate_startup

REPO_ROOT = Path(__file__).resolve().parents[2]


def _make_request(client_host: str, xff: str | None = None) -> Request:
    headers = []
    if xff is not None:
        headers.append((b"x-forwarded-for", xff.encode("utf-8")))
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/v1/health",
        "headers": headers,
        "client": (client_host, 12345),
    }
    return Request(scope)


def test_trusted_proxy_ips_validator_supports_csv_and_json():
    s_csv = Settings(TRUSTED_PROXY_IPS="127.0.0.1, 172.16.0.0/12, 10.0.0.0/8")
    assert s_csv.TRUSTED_PROXY_IPS == ["127.0.0.1", "172.16.0.0/12", "10.0.0.0/8"]

    s_json = Settings(TRUSTED_PROXY_IPS='["127.0.0.1", "172.16.0.0/12"]')
    assert s_json.TRUSTED_PROXY_IPS == ["127.0.0.1", "172.16.0.0/12"]


def test_get_client_ip_supports_docker_cidr_and_blocks_spoofing(monkeypatch):
    from app.core import rate_limit

    monkeypatch.setattr(
        rate_limit.settings,
        "TRUSTED_PROXY_IPS",
        ["127.0.0.1", "172.16.0.0/12", "testclient"],
    )

    # Docker Caddy container IP inside 172.16.0.0/12 -> trusts X-Forwarded-For
    req_docker = _make_request("172.18.0.5", "203.113.10.22, 172.18.0.5")
    assert get_client_ip(req_docker) == "203.113.10.22"

    # Legacy exact string match ("testclient") still works
    req_test = _make_request("testclient", "198.51.100.7")
    assert get_client_ip(req_test) == "198.51.100.7"

    # External untrusted IP trying to spoof X-Forwarded-For -> ignored!
    req_spoof = _make_request("45.77.12.34", "1.2.3.4")
    assert get_client_ip(req_spoof) == "45.77.12.34"


def test_validate_startup_passes_with_production_template_settings():
    prod_settings = SimpleNamespace(
        ENV="production",
        REDIS_URL="redis://:strongpass@redis:6379/0",
        HOTLINES_VERIFIED=True,
        HOTLINES_VERIFIED_SOURCE="Bo_Y_Te_VN_115_111",
        HOTLINES_VERIFIED_ON="2026-12-14",
        ALLOW_UNVERIFIED_HOTLINES=False,
        ALLOW_UNVERIFIED_UNTIL="",
        AUDIT_HASH_KEY="a" * 64,
        COMMUNITY_HMAC_KEY="b" * 64,
        AI_PROVIDER="gemini",
        GEMINI_ENABLED=True,
        GEMINI_D04_APPROVED=True,
        DATABASE_URL="postgresql+psycopg://postgres:secret@postgres:5432/mind_trace",
        ANALYTICS_DB_PATH="/app/data/analytics.db",
    )
    validate_startup(prod_settings)


def test_production_compose_and_caddy_security_invariants():
    compose_path = REPO_ROOT / "docker-compose.prod.yml"
    caddy_path = REPO_ROOT / "deploy" / "Caddyfile"
    env_example = REPO_ROOT / ".env.prod.example"
    workflow_path = REPO_ROOT / ".github" / "workflows" / "deploy.yml"

    assert compose_path.is_file()
    assert caddy_path.is_file()
    assert env_example.is_file()
    assert workflow_path.is_file()

    compose_txt = compose_path.read_text(encoding="utf-8")
    # Postgres and Redis must never bind public host ports in production
    assert "5432:5432" not in compose_txt
    assert "6379:6379" not in compose_txt
    # Persistent volumes for uploads & analytics data
    assert "backend_uploads:/app/uploads" in compose_txt
    assert "backend_data:/app/data" in compose_txt
    assert "ENV: production" in compose_txt

    # Caddy disables SSE buffering for /api/*
    caddy_txt = caddy_path.read_text(encoding="utf-8")
    assert "flush_interval -1" in caddy_txt
    assert "reverse_proxy backend:8000" in caddy_txt
    assert "reverse_proxy frontend:3000" in caddy_txt
