"""Tests cho Privacy Gateway (Phase 2) — viết trước khi triển khai (Bước 2).

Chỉ dùng dữ liệu tổng hợp, không dùng dữ liệu người dùng thật.
"""

from datetime import datetime, timedelta, timezone
import logging
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import get_password_hash
from app.models.models import IdentityVault, User, UserConsent


class _CountingMockProvider:
    name = "mock"

    def __init__(self, reply_text: str = "Mình lắng nghe bạn.", should_fail: bool = False):
        self.calls = 0
        self.captured_prompts: list[str] = []
        self.captured_contexts: list[list[str]] = []
        self.reply_text = reply_text
        self.should_fail = should_fail

    def generate(self, *, task_type: str, prompt: str, context: list[str]) -> str:
        self.calls += 1
        self.captured_prompts.append(prompt)
        self.captured_contexts.append(list(context))
        if self.should_fail:
            raise RuntimeError("Simulated upstream provider error")
        return self.reply_text


@pytest.fixture()
def gateway_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    user = User(
        id="gw-synth-user-1",
        email_blind_index=compute_blind_index("gw.synth@example.com"),
        hashed_password=get_password_hash("SynthPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Nguyễn Văn An"),
            email_encrypted=encrypt_field("gw.synth@example.com"),
        )
    )
    db.add(
        UserConsent(
            user_id=user.id,
            consent_type="ai_sharing",
            accepted=True,
        )
    )
    db.commit()

    yield db, user

    db.close()
    Base.metadata.drop_all(bind=engine)


# --- Redaction tests ---


def test_redacts_vietnamese_full_name_when_in_known_profile():
    from app.core.redaction import redact, scan

    text = "Hôm nay Nguyễn Văn An cảm thấy hơi mệt."
    redacted = redact(text, known_names=["Nguyễn Văn An"])
    assert "Nguyễn Văn An" not in redacted
    assert scan(redacted, known_names=["Nguyễn Văn An"]) == []


def test_redacts_phone_formats():
    from app.core.redaction import redact, scan

    samples = [
        "Gọi cho mình qua số 0912345678 nhé.",
        "Số của mình là 0912 345 678.",
        "Liên hệ +84912345678 khi cần.",
        "Hoặc 84912345678 đều được.",
    ]
    for sample in samples:
        redacted = redact(sample)
        assert "912" not in redacted
        assert "345" not in redacted
        assert scan(redacted) == []


def test_redacts_email():
    from app.core.redaction import redact, scan

    text = "Email liên hệ là synth.user99@example.com."
    redacted = redact(text)
    assert "synth.user99@example.com" not in redacted
    assert scan(redacted) == []


def test_redacts_cccd_12_digits():
    from app.core.redaction import redact, scan

    text = "Số CCCD của mình là 001099012345."
    redacted = redact(text)
    assert "001099012345" not in redacted
    assert scan(redacted) == []


def test_redacts_date_of_birth_patterns():
    from app.core.redaction import redact, scan

    for sample, raw_dob in [
        ("Mình sinh ngày 15/08/1995.", "15/08/1995"),
        ("DOB của mình là 1995-08-15.", "1995-08-15"),
    ]:
        redacted = redact(sample)
        assert raw_dob not in redacted
        assert scan(redacted) == []


def test_redacts_address_keyword_patterns():
    """Kiểm tra ẩn địa chỉ theo từ khóa (ví dụ 'số 12 đường').

    Giới hạn đã biết: chỉ dùng regex từ khóa tiếng Việt cơ bản (số nhà, đường,
    phường, quận, thành phố), không dùng NER ngoài nên không nhận diện tên địa
    danh tự do không kèm từ khóa.
    """
    from app.core.redaction import redact, scan

    text = "Mình đang ở số 12 đường Lê Lợi, phường Bến Nghé."
    redacted = redact(text)
    assert "số 12 đường" not in redacted.lower()
    assert scan(redacted) == []


def test_scanner_blocks_residual_identifier_after_redaction(monkeypatch):
    from app.core import redaction

    findings = redaction.scan("Liên hệ 0912345678 ngay")
    assert "phone" in findings


# --- Pipeline tests ---


def test_no_consent_no_provider_call(gateway_db):
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    consent = (
        db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "ai_sharing")
        .first()
    )
    consent.accepted = False
    db.commit()

    provider = _CountingMockProvider()
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay mình thấy buồn.",
        provider=provider,
    )
    assert provider.calls == 0
    assert res.status == "blocked_no_consent"
    assert isinstance(res.reply, str) and len(res.reply) > 0


def test_crisis_before_provider_call(gateway_db):
    from app.core.config import settings
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider()
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Mình muốn tự tử, không muốn sống nữa.",
        provider=provider,
    )
    assert provider.calls == 0
    assert res.is_crisis_signal is True
    assert res.emergency_contacts is not None
    hotlines_text = str(res.emergency_contacts)
    assert settings.EMERGENCY_FALLBACK_HOTLINE["number"] in hotlines_text
    assert settings.EMERGENCY_AMBULANCE_PHONE in hotlines_text


def test_crisis_reply_is_fixed_not_generated(gateway_db):
    from app.services.privacy_gateway import CRISIS_FIXED_REPLY_VI, PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider(reply_text="Phản hồi từ provider không được phép dùng")
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Tôi không muốn sống nữa.",
        provider=provider,
    )
    assert provider.calls == 0
    assert res.reply == CRISIS_FIXED_REPLY_VI


def test_minimal_context_limits_to_5_records_and_14_days(gateway_db):
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    now = datetime.now(timezone.utc)
    records = []
    # 50 bản ghi quá hạn (> 14 ngày) và 50 bản ghi trong hạn (<= 14 ngày)
    for i in range(50):
        records.append(SimpleNamespace(content=f"old-{i}", created_at=now - timedelta(days=20 + i)))
    for i in range(50):
        records.append(SimpleNamespace(content=f"recent-{i}", created_at=now - timedelta(hours=i + 1)))

    provider = _CountingMockProvider()
    PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay mình ổn.",
        context_records=records,
        provider=provider,
    )
    assert provider.calls == 1
    sent_ctx = provider.captured_contexts[0]
    assert len(sent_ctx) <= 5
    assert all(item.startswith("recent-") for item in sent_ctx)


def test_outgoing_prompt_has_no_direct_identifiers(gateway_db):
    from app.core.redaction import scan
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider()
    PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Mình là Nguyễn Văn An, SĐT 0912345678, email gw.synth@example.com, sinh 15/08/1995.",
        provider=provider,
    )
    assert provider.calls == 1
    outgoing = provider.captured_prompts[0]
    assert "Nguyễn Văn An" not in outgoing
    assert "0912345678" not in outgoing
    assert "gw.synth@example.com" not in outgoing
    assert scan(outgoing, known_names=["Nguyễn Văn An"]) == []


def test_residual_identifier_returns_safe_200_not_422(gateway_db, monkeypatch):
    from app.models.models import AIGatewayAudit
    from app.services import privacy_gateway as pg_module
    from app.services.privacy_gateway import PrivacyGateway, RESIDUAL_PII_SAFE_REPLY_VI

    db, user = gateway_db
    provider = _CountingMockProvider()
    # Giả lập bộ redact bỏ sót số điện thoại để kiểm tra lớp quét thứ 2
    monkeypatch.setattr(pg_module, "redact", lambda text, known_names=None: text)

    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Số mình là 0912345678.",
        provider=provider,
    )
    assert provider.calls == 0
    assert res.http_status == 200
    assert res.reply == RESIDUAL_PII_SAFE_REPLY_VI
    audit = db.query(AIGatewayAudit).order_by(AIGatewayAudit.created_at.desc()).first()
    assert audit is not None
    assert "phone" in (audit.detected_types or "")
    assert "0912345678" not in (audit.detected_types or "")


def test_post_process_removes_echoed_identifiers(gateway_db):
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider(
        reply_text="Chào Nguyễn Văn An, bạn có thể liên hệ 0912345678 hoặc gw.synth@example.com."
    )
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay mình thấy hơi căng thẳng.",
        provider=provider,
    )
    assert "Nguyễn Văn An" not in res.reply
    assert "0912345678" not in res.reply
    assert "gw.synth@example.com" not in res.reply


def test_audit_record_has_no_content(gateway_db):
    from app.models.models import AIGatewayAudit
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    canary = "NOI_DUNG_CANARY_AUDIT_KHONG_LUU"
    provider = _CountingMockProvider()
    PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message=canary,
        request_id="req-audit-1",
        provider=provider,
    )
    audit = db.query(AIGatewayAudit).filter(AIGatewayAudit.request_id == "req-audit-1").first()
    assert audit is not None
    assert audit.created_at is not None
    assert audit.request_id == "req-audit-1"
    assert audit.task_type == "chat"
    assert audit.provider == "mock"
    assert audit.status == "ok"
    assert "message" in (audit.sent_fields or "")
    for val in audit.__dict__.values():
        assert canary not in str(val)


def test_logs_do_not_contain_content(gateway_db, caplog):
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    canary = "CANARY_SECRET_CHAT_MESSAGE_XYZ"
    provider = _CountingMockProvider()
    with caplog.at_level(logging.DEBUG):
        PrivacyGateway.process_chat(
            db=db,
            user_id=user.id,
            message=canary,
            provider=provider,
        )
    assert canary not in caplog.text


def test_provider_error_returns_generic_message_no_retry_with_raw_data(gateway_db):
    from app.services.privacy_gateway import PROVIDER_ERROR_SAFE_REPLY_VI, PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider(should_fail=True)
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Mình tên Nguyễn Văn An, hôm nay hơi mệt.",
        provider=provider,
    )
    assert provider.calls == 1
    assert res.status == "provider_error"
    assert res.reply == PROVIDER_ERROR_SAFE_REPLY_VI


def test_gemini_stub_refuses_without_explicit_enable():
    from app.services.ai_providers.gemini_stub import GeminiStubProvider

    with pytest.raises(RuntimeError):
        GeminiStubProvider(gemini_enabled=False)

    stub = GeminiStubProvider(gemini_enabled=True)
    with pytest.raises(NotImplementedError):
        stub.generate(task_type="chat", prompt="Xin chào", context=[])


def test_audit_records_detected_types_from_original_input(gateway_db):
    from app.models.models import AIGatewayAudit
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider()
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Liên hệ mình qua SĐT 0912345678 hoặc email synth.audit@example.com nhé.",
        request_id="req-audit-detected-types",
        provider=provider,
    )
    assert res.status == "ok"
    assert provider.calls == 1
    audit = (
        db.query(AIGatewayAudit)
        .filter(AIGatewayAudit.request_id == "req-audit-detected-types")
        .first()
    )
    assert audit is not None
    assert "phone" in (audit.detected_types or "")
    assert "email" in (audit.detected_types or "")


def test_audit_records_name_only_when_in_known_names(gateway_db):
    from app.models.models import AIGatewayAudit
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider()
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay Nguyễn Văn An thấy hơi mệt.",
        request_id="req-audit-name-only",
        provider=provider,
    )
    assert res.status == "ok"
    assert provider.calls == 1
    audit = (
        db.query(AIGatewayAudit)
        .filter(AIGatewayAudit.request_id == "req-audit-name-only")
        .first()
    )
    assert audit is not None
    assert "name" in (audit.detected_types or "")


def test_audit_clean_message_has_empty_detected_types(gateway_db):
    from app.models.models import AIGatewayAudit
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gateway_db
    provider = _CountingMockProvider()
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay thời tiết rất dễ chịu.",
        request_id="req-audit-clean",
        provider=provider,
    )
    assert res.status == "ok"
    assert provider.calls == 1
    audit = (
        db.query(AIGatewayAudit)
        .filter(AIGatewayAudit.request_id == "req-audit-clean")
        .first()
    )
    assert audit is not None
    assert audit.detected_types is None
