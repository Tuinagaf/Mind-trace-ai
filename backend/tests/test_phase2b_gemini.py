"""Tests cho Gemini REST provider qua httpx.MockTransport (Bước 3 — viết trước khi triển khai).

Không gọi mạng thật, không dùng SDK google-genai, chỉ dùng dữ liệu tổng hợp.
"""

import json
import logging

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import get_password_hash
from app.models.models import AIGatewayAudit, IdentityVault, User, UserConsent

FAKE_API_KEY = "FAKE-GEMINI-KEY-TEST-ONLY-999"


@pytest.fixture()
def gemini_db():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSessionLocal()

    user = User(
        id="gemini-synth-user-1",
        email_blind_index=compute_blind_index("gemini.synth@example.com"),
        hashed_password=get_password_hash("GeminiSynth@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Trần Minh Tâm"),
            email_encrypted=encrypt_field("gemini.synth@example.com"),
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


def _ok_gemini_json(text: str = "Mình đang lắng nghe bạn.") -> dict:
    return {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": text}],
                }
            }
        ]
    }


def test_request_url_is_generate_content_endpoint():
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json=_ok_gemini_json())

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert len(captured) == 1
    assert (
        str(captured[0].url)
        == "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent"
    )


def test_api_key_in_header_not_url():
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        return httpx.Response(200, json=_ok_gemini_json())

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    provider.generate(task_type="chat", prompt="Xin chào", context=[])
    req = captured[0]
    assert req.headers.get("x-goog-api-key") == FAKE_API_KEY
    assert FAKE_API_KEY not in str(req.url)
    assert FAKE_API_KEY not in req.content.decode("utf-8")


def test_api_key_not_in_logs_or_error_messages(caplog):
    from app.services.ai_providers.gemini_stub import GeminiProviderError, GeminiRestProvider

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": {"message": f"Bad key {FAKE_API_KEY}"}})

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    with caplog.at_level(logging.DEBUG):
        with pytest.raises(GeminiProviderError) as exc_info:
            provider.generate(task_type="chat", prompt="Xin chào", context=[])

    assert FAKE_API_KEY not in str(exc_info.value)
    assert FAKE_API_KEY not in caplog.text


def test_timeout_connect_5_read_20():
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(lambda _r: httpx.Response(200, json=_ok_gemini_json())),
    )
    assert provider.timeout.connect == 5.0
    assert 5.0 <= provider.timeout.read <= 20.0


def test_max_output_tokens_512_in_request_body():
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    captured: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(json.loads(request.content.decode("utf-8")))
        return httpx.Response(200, json=_ok_gemini_json())

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert captured[0]["generationConfig"]["maxOutputTokens"] == 512


def test_no_retry_on_network_error():
    from app.services.ai_providers.gemini_stub import GeminiProviderError, GeminiRestProvider

    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ConnectError("raw connect failure", request=request)

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(GeminiProviderError):
        provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert calls == 1


def test_no_retry_on_timeout():
    from app.services.ai_providers.gemini_stub import GeminiProviderError, GeminiRestProvider

    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        raise httpx.ReadTimeout("raw read timeout", request=request)

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(GeminiProviderError):
        provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert calls == 1


def test_no_retry_on_5xx(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PROVIDER_ERROR_SAFE_REPLY_VI, PrivacyGateway

    db, user = gemini_db
    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(500, json={"error": {"message": "Internal Google error"}})

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    res = PrivacyGateway.process_chat(
        db=db, user_id=user.id, message="Hôm nay mình hơi mệt.", provider=provider
    )
    assert calls == 1
    assert res.reply == PROVIDER_ERROR_SAFE_REPLY_VI
    assert "Internal Google error" not in res.reply


def test_no_retry_on_4xx():
    from app.services.ai_providers.gemini_stub import GeminiProviderError, GeminiRestProvider

    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(400, json={"error": {"message": "Bad request"}})

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    with pytest.raises(GeminiProviderError):
        provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert calls == 1


def test_429_returns_quota_safe_message_status_provider_quota(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PROVIDER_QUOTA_SAFE_REPLY_VI, PrivacyGateway

    db, user = gemini_db

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "Quota exceeded"}})

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    res = PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay mình hơi mệt.",
        request_id="req-429-1",
        provider=provider,
    )
    assert res.status == "provider_quota"
    assert res.reply == PROVIDER_QUOTA_SAFE_REPLY_VI
    audit = db.query(AIGatewayAudit).filter(AIGatewayAudit.request_id == "req-429-1").first()
    assert audit is not None
    assert audit.status == "provider_quota"


def test_network_error_returns_fixed_safe_message_no_raw_error(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PROVIDER_ERROR_SAFE_REPLY_VI, PrivacyGateway

    db, user = gemini_db

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("secret-internal-host-10.0.0.5", request=request)

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    res = PrivacyGateway.process_chat(
        db=db, user_id=user.id, message="Hôm nay mình ổn.", provider=provider
    )
    assert res.reply == PROVIDER_ERROR_SAFE_REPLY_VI
    assert "secret-internal-host" not in res.reply


def test_payload_contains_only_gateway_output(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gemini_db
    captured_bodies: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_bodies.append(request.content.decode("utf-8"))
        return httpx.Response(200, json=_ok_gemini_json())

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Mình là Trần Minh Tâm, SĐT 0912345678, email gemini.synth@example.com.",
        provider=provider,
    )
    assert len(captured_bodies) == 1
    body_text = captured_bodies[0]
    assert "Trần Minh Tâm" not in body_text
    assert "0912345678" not in body_text
    assert "gemini.synth@example.com" not in body_text


def test_payload_has_no_user_id_or_profile_fields(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gemini_db
    captured_bodies: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_bodies.append(request.content.decode("utf-8"))
        return httpx.Response(200, json=_ok_gemini_json())

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    PrivacyGateway.process_chat(
        db=db,
        user_id=user.id,
        message="Hôm nay mình thấy bình thường.",
        provider=provider,
    )
    body_text = captured_bodies[0]
    assert user.id not in body_text
    assert "gemini.synth@example.com" not in body_text
    assert "Trần Minh Tâm" not in body_text


def test_response_postprocessed_by_gateway(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PrivacyGateway

    db, user = gemini_db

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_ok_gemini_json("Bạn có thể gọi số 0912345678 để được hỗ trợ nhé."),
        )

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    res = PrivacyGateway.process_chat(
        db=db, user_id=user.id, message="Hôm nay mình thấy hơi lo.", provider=provider
    )
    assert "0912345678" not in res.reply


def test_disabled_flag_blocks_transport_call():
    from app.services.ai_providers import create_ai_provider

    calls = 0

    def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json=_ok_gemini_json())

    with pytest.raises(RuntimeError):
        create_ai_provider(ai_provider="gemini", gemini_enabled=False)
    assert calls == 0


def test_requires_d04_conclusion_for_real_send():
    from app.services.ai_providers.gemini_stub import GeminiRestProvider

    with pytest.raises(RuntimeError, match="D-04"):
        GeminiRestProvider(
            api_key=FAKE_API_KEY,
            model="gemini-1.5-flash",
            gemini_enabled=True,
            d04_approved=False,
            transport=httpx.MockTransport(lambda _r: httpx.Response(200, json=_ok_gemini_json())),
        )


def test_malformed_response_returns_safe_message(gemini_db):
    from app.services.ai_providers.gemini_stub import GeminiRestProvider
    from app.services.privacy_gateway import PROVIDER_ERROR_SAFE_REPLY_VI, PrivacyGateway

    db, user = gemini_db

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"unexpected": "structure"})

    provider = GeminiRestProvider(
        api_key=FAKE_API_KEY,
        model="gemini-1.5-flash",
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    res = PrivacyGateway.process_chat(
        db=db, user_id=user.id, message="Hôm nay mình ổn.", provider=provider
    )
    assert res.status == "provider_error"
    assert res.reply == PROVIDER_ERROR_SAFE_REPLY_VI
