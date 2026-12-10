"""Tests for context_builder (token budget & trimming), ai_provider selection, and counsel chat wiring."""

import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.encryption import encrypt_field
from app.core.security import create_access_token
from app.main import app
from app.models.companion import ChatSession, Conversation, DailyMood, Message, SessionInsight, UserMemory
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_build_context_respects_budget_keeps_mood_newest_memory_last_turns_and_omitted_note():
    from app.services.context_builder import build_context

    uid1, _ = _make_user("ctx_u1")
    uid2, _ = _make_user("ctx_u2")
    now = datetime.now(timezone.utc)

    db = SessionLocal()
    try:
        # Seed user 2 private data to ensure zero cross-user leakage
        db.add(
            UserMemory(
                user_id=uid2,
                content=encrypt_field("OTHER_USER_SECRET_MEMORY_999"),
                created_at=now,
                updated_at=now,
            )
        )

        # Seed user 1 daily_mood, memories (oldest -> newest), and insight
        db.add(
            DailyMood(
                user_id=uid1,
                day=now.date(),
                score=0.5,
                label=4,
                session_count=2,
                topics=["sleep"],
            )
        )
        for i in range(10):
            ts = now - timedelta(minutes=10 - i)
            label = "NEWEST_MEMORY_MUST_KEEP" if i == 9 else f"OLDER_MEMORY_{i}_" + ("x" * 120)
            db.add(
                UserMemory(
                    user_id=uid1,
                    content=encrypt_field(label),
                    created_at=ts,
                    updated_at=ts,
                )
            )

        sid = str(uuid.uuid4())
        db.add(ChatSession(id=sid, user_id=uid1, title="Phiên dài", mode="counsel", status="open", started_at=now))
        db.add(Conversation(id=sid, user_id=uid1, title="Phiên dài"))
        db.flush()

        # Add 1 recent closed session + insight
        old_sid = str(uuid.uuid4())
        db.add(
            ChatSession(
                id=old_sid,
                user_id=uid1,
                title="Phiên cũ",
                mode="counsel",
                status="closed",
                started_at=now - timedelta(days=1),
                closed_at=now - timedelta(days=1),
            )
        )
        db.flush()
        db.add(
            SessionInsight(
                session_id=old_sid,
                user_id=uid1,
                score=0.4,
                label=4,
                topics=["work"],
                summary="Phiên trước ghi nhận xu hướng tích cực về công việc.",
                created_at=now - timedelta(days=1),
            )
        )

        # Add 50 turns (25 user + 25 companion) to current session
        for i in range(50):
            sender = "user" if i % 2 == 0 else "companion"
            marker = f"TURN_{i}_LATEST_KEEP" if i >= 48 else f"TURN_{i}_" + ("nội dung dài " * 12)
            db.add(
                Message(
                    conversation_id=sid,
                    session_id=sid,
                    sender_type=sender,
                    content=encrypt_field(marker),
                    created_at=now + timedelta(seconds=i),
                )
            )
        db.commit()

        budget = 600
        ctx = build_context(db, user_id=uid1, session_id=sid, token_budget=budget)
        assert ctx["estimated_tokens"] <= budget
        assert ctx["omitted_turns"] > 0
        assert "đã lược bớt" in ctx["text"]
        assert "NEWEST_MEMORY_MUST_KEEP" in ctx["text"]
        assert len(ctx["daily_moods"]) == 1
        assert "TURN_48_LATEST_KEEP" in ctx["text"]
        assert "TURN_49_LATEST_KEEP" in ctx["text"]
        assert "OTHER_USER_SECRET_MEMORY_999" not in ctx["text"]
    finally:
        db.close()


def test_ai_provider_selection_and_no_key_in_logs(monkeypatch, caplog):
    from app.services.ai_provider import GeminiProvider, MockProvider, get_ai_provider

    secret_key = "FAKE_GEMINI_SECRET_KEY_DO_NOT_LOG_12345"

    # Default -> MockProvider
    monkeypatch.setattr(settings, "GEMINI_ENABLED", False)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", False)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    assert isinstance(get_ai_provider(), MockProvider)

    # Missing D04 -> MockProvider, key must NOT appear in logs
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", False)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", secret_key)
    with caplog.at_level(logging.WARNING):
        provider = get_ai_provider()
    assert isinstance(provider, MockProvider)
    assert secret_key not in caplog.text

    # Missing key -> MockProvider
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", "")
    assert isinstance(get_ai_provider(), MockProvider)

    # All 3 conditions present + AI_PROVIDER=gemini -> GeminiProvider (instantiated only, NO network call)
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", secret_key)
    provider_real = get_ai_provider()
    assert isinstance(provider_real, GeminiProvider)

    # AI_PROVIDER=mock must return MockProvider even if GEMINI_ENABLED, D04, and key are all set
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")
    assert isinstance(get_ai_provider(), MockProvider)


def test_gemini_key_rotation_on_429_and_no_key_in_logs(monkeypatch, caplog):
    import httpx
    from app.services.ai_provider import GeminiProvider, get_ai_provider

    keys = ["FAKE_KEY_ONE_111", "FAKE_KEY_TWO_222", "FAKE_KEY_THREE_333"]
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", ",".join(keys))

    provider = get_ai_provider()
    assert isinstance(provider, GeminiProvider)

    used_keys = []

    class _FakeResp:
        def __init__(self, status_code: int, text: str = ""):
            self.status_code = status_code
            self._text = text

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}

    def _fake_post(self, url, headers=None, json=None):
        k = (headers or {}).get("x-goog-api-key")
        used_keys.append(k)
        if k == "FAKE_KEY_ONE_111":
            return _FakeResp(429)
        return _FakeResp(200, "Phản hồi thành công từ khóa thứ hai.")

    monkeypatch.setattr(httpx.Client, "post", _fake_post)

    with caplog.at_level(logging.WARNING):
        reply1 = provider.generate("system", "context", "Mình hơi mệt hôm nay.")
    assert reply1 == "Phản hồi thành công từ khóa thứ hai."
    assert used_keys == ["FAKE_KEY_ONE_111", "FAKE_KEY_TWO_222"]
    for k in keys:
        assert k not in caplog.text

    # Second call should skip key 1 (in cooldown) and use an available key directly
    used_keys.clear()
    reply2 = provider.generate("system", "context", "Cảm ơn bạn.")
    assert reply2 == "Phản hồi thành công từ khóa thứ hai."
    assert "FAKE_KEY_ONE_111" not in used_keys

    # All keys 429 -> safe fallback, no exception, no keys in logs
    def _all_429(self, url, headers=None, json=None):
        return _FakeResp(429)

    monkeypatch.setattr(httpx.Client, "post", _all_429)
    with caplog.at_level(logging.WARNING):
        reply3 = provider.generate("system", "context", "Lượt thứ ba.")
    assert "an toàn" in reply3.lower() or "lắng nghe" in reply3.lower()
    for k in keys:
        assert k not in caplog.text


def test_counsel_chat_uses_context_and_provider_and_saves_messages(monkeypatch):
    from app.services import ai_provider

    calls = []

    class _StubProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            calls.append((system_prompt, context, user_message))
            return "Mình đang lắng nghe bạn. Bạn có thể thử hít thở chậm vài nhịp nhé."

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: _StubProvider())

    uid, headers = _make_user("ctx_counsel")
    from app.repositories.consent_repository import ConsentRepository

    db = SessionLocal()
    try:
        ConsentRepository.upsert_consent(db, uid, "ai_sharing", True)
        db.commit()
    finally:
        db.close()

    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Hôm nay mình hơi mệt vì công việc."},
    )
    assert r_msg.status_code in (200, 201)
    assert len(calls) == 1
    assert "không chẩn đoán" in calls[0][0].lower()
    assert r_msg.json()["data"]["companion_message"]["content"].startswith("Mình đang lắng nghe bạn.")

    # Verify saved in messages via GET detail
    r_det = client.get(f"/api/v1/chat/sessions/{sid}", headers=headers)
    assert r_det.status_code == 200
    msgs = r_det.json()["data"]["messages"]
    assert len(msgs) == 2
    assert msgs[1]["sender_type"] == "companion"
    assert msgs[1]["content"].startswith("Mình đang lắng nghe bạn.")


def test_gemini_two_429_succeeds_on_third_and_timeout_5xx_empty_fallback(monkeypatch, caplog):
    import httpx
    from app.services.ai_provider import GeminiProvider

    keys = ["ROT_KEY_A_111", "ROT_KEY_B_222", "ROT_KEY_C_333"]
    provider = GeminiProvider(
        api_keys=keys,
        model="gemini-1.5-flash",
        base_url="https://example.invalid/v1beta",
        read_timeout=20.0,
        cooldown_seconds=60,
    )

    class _FakeResp:
        def __init__(self, status_code: int, payload=None):
            self.status_code = status_code
            self._payload = payload if payload is not None else {}

        def json(self):
            return self._payload

    # (a) First 2 keys return 429, 3rd key succeeds
    tried = []

    def _two_429_then_ok(self, url, headers=None, json=None):
        k = (headers or {}).get("x-goog-api-key")
        tried.append(k)
        if k in ("ROT_KEY_A_111", "ROT_KEY_B_222"):
            return _FakeResp(429)
        return _FakeResp(200, {"candidates": [{"content": {"parts": [{"text": "Thành công từ khóa 3."}]}}]})

    monkeypatch.setattr(httpx.Client, "post", _two_429_then_ok)
    with caplog.at_level(logging.WARNING):
        out = provider.generate("sys", "ctx", "Xin chào")
    assert out == "Thành công từ khóa 3."
    assert tried == ["ROT_KEY_A_111", "ROT_KEY_B_222", "ROT_KEY_C_333"]
    for k in keys:
        assert k not in caplog.text

    # (b) Timeout -> safe fallback (no retry loop)
    def _raise_timeout(self, url, headers=None, json=None):
        raise httpx.ReadTimeout("simulated timeout")

    monkeypatch.setattr(httpx.Client, "post", _raise_timeout)
    out_to = provider.generate("sys", "ctx", "Xin chào")
    assert "an toàn" in out_to.lower() or "lắng nghe" in out_to.lower()

    # (b2) 5xx -> safe fallback
    monkeypatch.setattr(httpx.Client, "post", lambda self, url, headers=None, json=None: _FakeResp(503))
    out_5xx = provider.generate("sys", "ctx", "Xin chào")
    assert "an toàn" in out_5xx.lower() or "lắng nghe" in out_5xx.lower()

    # (c) Empty Gemini response -> safe fallback
    monkeypatch.setattr(httpx.Client, "post", lambda self, url, headers=None, json=None: _FakeResp(200, {"candidates": []}))
    out_empty = provider.generate("sys", "ctx", "Xin chào")
    assert "an toàn" in out_empty.lower() or "lắng nghe" in out_empty.lower()


def test_ai_service_uses_ai_provider_not_legacy_ai_api_key(monkeypatch):
    from pathlib import Path
    from app.services import ai_provider
    from app.services.ai_service import AIService

    src = (Path(__file__).resolve().parents[1] / "app" / "services" / "ai_service.py").read_text(encoding="utf-8")
    assert "AI_API_KEY" not in src

    called = []

    class _FakeGemini(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            called.append(user_message)
            return "Phản hồi qua ai_provider."

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: _FakeGemini())
    res = AIService.chat_companion("Hôm nay mình hơi căng thẳng.")
    assert called == ["Hôm nay mình hơi căng thẳng."]
    assert res["reply"] == "Phản hồi qua ai_provider."
    assert res["is_crisis_signal"] is False


def test_counsel_chat_blocks_without_ai_sharing_consent(monkeypatch):
    from app.models.models import AIGatewayAudit
    from app.services import ai_provider

    calls = []

    class _FailIfCalledProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            calls.append(user_message)
            raise AssertionError("AI provider must NOT be called without ai_sharing consent")

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: _FailIfCalledProvider())

    uid, headers = _make_user("ctx_counsel_no_consent")
    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Hôm nay mình hơi mệt mỏi."},
    )
    assert r_msg.status_code in (200, 201)
    assert calls == []
    reply = r_msg.json()["data"]["companion_message"]["content"]
    assert "ai_sharing" in reply

    from app.repositories.ai_audit_repository import compute_user_id_hash

    db = SessionLocal()
    try:
        audit = (
            db.query(AIGatewayAudit)
            .filter(AIGatewayAudit.user_id_hash == compute_user_id_hash(uid))
            .order_by(AIGatewayAudit.created_at.desc())
            .first()
        )
        assert audit is not None
        assert audit.status == "blocked_no_consent"
        assert audit.provider == "none"
    finally:
        db.close()


def test_counsel_chat_short_circuits_on_crisis_without_calling_provider(monkeypatch):
    from app.models.models import AIGatewayAudit
    from app.repositories.consent_repository import ConsentRepository
    from app.services import ai_provider

    calls = []

    class _FailIfCalledProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            calls.append(user_message)
            raise AssertionError("AI provider must NOT be called on crisis message")

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: _FailIfCalledProvider())

    uid, headers = _make_user("ctx_counsel_crisis")
    db = SessionLocal()
    try:
        ConsentRepository.upsert_consent(db, uid, "ai_sharing", True)
        db.commit()
    finally:
        db.close()

    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Mình thấy tuyệt vọng và muốn tự tử."},
    )
    assert r_msg.status_code in (200, 201)
    assert calls == []
    data = r_msg.json()["data"]
    assert data["is_crisis_signal"] is True
    assert "đường dây" in data["companion_message"]["content"].lower()

    from app.repositories.ai_audit_repository import compute_user_id_hash

    db = SessionLocal()
    try:
        audit = (
            db.query(AIGatewayAudit)
            .filter(AIGatewayAudit.user_id_hash == compute_user_id_hash(uid))
            .order_by(AIGatewayAudit.created_at.desc())
            .first()
        )
        assert audit is not None
        assert audit.status == "crisis_local"
        assert audit.provider == "none"
    finally:
        db.close()


def test_gemini_rest_provider_shares_key_pool_cooldown_with_gemini_provider(monkeypatch):
    import httpx
    from app.services.ai_provider import (
        GeminiProvider,
        get_ai_provider,
        reset_shared_gemini_key_pools,
    )
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    reset_shared_gemini_key_pools()
    keys = ["SHARED_KEY_ONE_111", "SHARED_KEY_TWO_222"]
    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "GEMINI_ENABLED", True)
    monkeypatch.setattr(settings, "GEMINI_D04_APPROVED", True)
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEYS", ",".join(keys))

    rest_seen = []

    def _rest_handler(request: httpx.Request) -> httpx.Response:
        k = request.headers.get("x-goog-api-key")
        rest_seen.append(k)
        if k == "SHARED_KEY_ONE_111":
            return httpx.Response(429, json={"error": {"message": "quota"}})
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": "OK từ khóa 2"}]}}]},
        )

    rest_provider = GeminiRestProvider(
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(_rest_handler),
    )
    out1 = rest_provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert out1 == "OK từ khóa 2"
    assert rest_seen == ["SHARED_KEY_ONE_111", "SHARED_KEY_TWO_222"]

    # Now call GeminiProvider via get_ai_provider() -> MUST share the same key pool and skip KEY_ONE!
    gemini_provider = get_ai_provider()
    assert isinstance(gemini_provider, GeminiProvider)

    gp_seen = []

    class _FakeResp:
        status_code = 200

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": "OK từ GeminiProvider"}]}}]}

    def _fake_post(self, url, headers=None, json=None):
        gp_seen.append((headers or {}).get("x-goog-api-key"))
        return _FakeResp()

    monkeypatch.setattr(httpx.Client, "post", _fake_post)
    out2 = gemini_provider.generate("system", "ctx", "Chào bạn")
    assert out2 == "OK từ GeminiProvider"
    assert gp_seen == ["SHARED_KEY_TWO_222"]
