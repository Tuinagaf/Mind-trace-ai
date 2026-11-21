import logging
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import (
    Conversation,
    ConversationStressSignal,
    IdentityVault,
    Message,
    User,
)
from app.repositories.consent_repository import ConsentRepository
from app.services.conversation_stress_service import ConversationStressService
from app.services.stress_scorer import MockStressScorer, privacy_gateway


@pytest.fixture()
def stress_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()
    user = User(
        id="stress-user-1",
        email_blind_index=compute_blind_index("stress1@example.com"),
        hashed_password=get_password_hash("StressPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Stress User"),
            email_encrypted=encrypt_field("stress1@example.com"),
        )
    )
    db.commit()
    yield db, user, create_access_token(user.id)

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _add_user_messages(db, user_id: str, conv_id: str, messages: list[str], crisis: bool = False):
    conv = db.query(Conversation).filter(Conversation.id == conv_id).first()
    if not conv:
        conv = Conversation(id=conv_id, user_id=user_id, title="Test")
        db.add(conv)
        db.flush()
    for txt in messages:
        db.add(
            Message(
                conversation_id=conv_id,
                sender_type="user",
                content=txt,
                is_crisis_flag=crisis,
            )
        )
    db.commit()


def test_privacy_gateway_stub_raises_not_implemented():
    with pytest.raises(NotImplementedError):
        privacy_gateway(["tin nhắn mẫu"], "before")


def test_flag_disabled_does_not_write_or_call_scorer(stress_db):
    db, user, token = stress_db
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
    db.commit()

    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    conv_id = None
    for idx in range(3):
        payload = {"message": f"Tin nhắn số {idx}"}
        if conv_id is not None:
            payload["conversation_id"] = conv_id
        res = client.post(
            "/api/v1/ai/chat",
            headers={"Authorization": f"Bearer {token}", "Idempotency-Key": f"stress-scorer-key-{idx}"},
            json=payload,
        )
        assert res.status_code == 200
        conv_id = res.json()["data"]["conversation_id"]

    assert db.query(ConversationStressSignal).count() == 0


def test_missing_consent_does_not_write(stress_db):
    db, user, _tok = stress_db
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", False)
    db.commit()
    _add_user_messages(db, user.id, "conv-noconsent", ["m1", "m2", "m3"])

    res = ConversationStressService.evaluate_and_record(
        db,
        user_id=user.id,
        conversation_id="conv-noconsent",
        scorer=MockStressScorer(),
        enabled_override=True,
    )
    assert res is None
    assert db.query(ConversationStressSignal).count() == 0


def test_crisis_sets_flagged_true_and_score_null(stress_db):
    db, user, _tok = stress_db
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
    db.commit()
    _add_user_messages(
        db,
        user.id,
        "conv-crisis",
        ["tôi muốn tự tử", "rất mệt mỏi", "không muốn sống nữa"],
        crisis=True,
    )

    rec = ConversationStressService.evaluate_and_record(
        db,
        user_id=user.id,
        conversation_id="conv-crisis",
        scorer=MockStressScorer(),
        enabled_override=True,
    )
    assert rec is not None
    assert rec.is_crisis_flagged is True
    assert rec.score_1_5 is None


def test_fewer_than_3_messages_does_not_write(stress_db):
    db, user, _tok = stress_db
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
    db.commit()
    _add_user_messages(db, user.id, "conv-short", ["tin 1", "tin 2"])

    rec = ConversationStressService.evaluate_and_record(
        db,
        user_id=user.id,
        conversation_id="conv-short",
        scorer=MockStressScorer(),
        enabled_override=True,
    )
    assert rec is None
    assert db.query(ConversationStressSignal).count() == 0


def test_low_confidence_stores_score_null_and_safe_logging(stress_db, caplog):
    db, user, _tok = stress_db
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
    db.commit()
    secret_msg = "TIN_NHAN_RIENG_TU_KHONG_DUOC_LOG"
    secret_label = "detailed_clinical_label_xyz"
    _add_user_messages(db, user.id, "conv-lowconf", [secret_msg, "tin 2", "tin 3"])

    with caplog.at_level(logging.INFO):
        rec = ConversationStressService.evaluate_and_record(
            db,
            user_id=user.id,
            conversation_id="conv-lowconf",
            scorer=MockStressScorer(confidence=0.4, label=secret_label),
            enabled_override=True,
        )

    assert rec is not None
    assert rec.score_1_5 is None
    assert rec.confidence == 0.4
    log_text = caplog.text
    assert secret_msg not in log_text
    assert secret_label not in log_text
