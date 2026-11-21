"""Tests cho allowlist của ai_gateway_audit và kiểm tra AUDIT_HASH_KEY (Bước 3f)."""

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.startup_checks import validate_production_startup
from app.models.models import AIGatewayAudit
from app.repositories.ai_audit_repository import AIAuditRepository


@pytest.fixture()
def audit_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()
    yield db
    db.close()
    Base.metadata.drop_all(bind=engine)


def test_audit_rejects_disallowed_detected_types_and_sent_fields(audit_db):
    with pytest.raises(ValueError):
        AIAuditRepository.record_audit(
            audit_db,
            request_id="req-bad-det",
            user_id="user-1",
            task_type="chat",
            provider="mock",
            status="blocked_residual_pii",
            detected_types=["a@b.com"],
            sent_fields=["message"],
        )
    assert audit_db.query(AIGatewayAudit).count() == 0

    with pytest.raises(ValueError):
        AIAuditRepository.record_audit(
            audit_db,
            request_id="req-bad-field",
            user_id="user-1",
            task_type="chat",
            provider="mock",
            status="ok",
            detected_types=["phone"],
            sent_fields=["a@b.com"],
        )
    assert audit_db.query(AIGatewayAudit).count() == 0

    with pytest.raises(ValueError):
        AIGatewayAudit(
            task_type="chat",
            provider="mock",
            status="ok",
            detected_types="a@b.com",
        )


def test_audit_accepts_allowlisted_values_and_hashes_user_id(audit_db):
    row = AIAuditRepository.record_audit(
        audit_db,
        request_id="req-ok-1",
        user_id="user-synth-1",
        task_type="chat",
        provider="mock",
        status="ok",
        detected_types=["phone", "email"],
        sent_fields=["message", "reply"],
    )
    assert row.user_id_hash is not None
    assert "user-synth-1" not in row.user_id_hash
    assert len(row.user_id_hash) == 64
    assert row.retention_until > row.created_at


def test_production_startup_requires_audit_hash_key():
    with pytest.raises(RuntimeError, match="AUDIT_HASH_KEY"):
        validate_production_startup(
            env="production",
            redis_url="redis://localhost:6379/0",
            hotlines_verified=True,
            verified_source="MOH",
            verified_on="2026-11-21",
            audit_hash_key="",
            analytics_db_path="/tmp/test_analytics.db",
        )


def test_startup_refuses_gemini_when_not_enabled():
    with pytest.raises(RuntimeError, match="GEMINI_ENABLED=false"):
        validate_production_startup(
            env="development",
            redis_url="",
            hotlines_verified=False,
            ai_provider="gemini",
            gemini_enabled=False,
        )
