"""Comprehensive tests for AI Phase 1 P0 fixes, Vent mode, and 50 Knowledge Articles (25 VN + 25 Intl)."""

from __future__ import annotations

import uuid
from datetime import date

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import SessionLocal
from app.main import app
from app.models.companion import DailyMood
from app.models.knowledge import KnowledgeArticle
from app.models.privacy import UserConsent
from app.services.ai_content_safety_service import _gemini_scan, _heuristic_scan
from app.services.ai_provider import GeminiProvider, _crisis_reply_text
from app.services.cancel_reason_grader import grade_cancel_reason
from app.services.context_builder import build_context
from app.services.crisis_service import CrisisService
from app.services.knowledge_rag import retrieve_relevant_knowledge
from app.services.knowledge_seed import seed_default_knowledge_articles
from app.services.stress_topic_service import extract_topic_signals_from_text
from app.services.wellness_service import AdaptiveWellnessService

client = TestClient(app)


def _register_user(prefix: str = "aiph1") -> tuple[str, dict[str, str]]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": "Password123!",
            "full_name": "Người Dùng Kiểm Thử",
            "consents": {"terms": True, "privacy": True, "ai_sharing": True},
        },
    )
    assert r.status_code in (200, 201), r.text
    r_login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert r_login.status_code == 200, r_login.text
    token = r_login.json()["data"]["access_token"]
    csrf = r_login.cookies.get("csrf_token") or client.cookies.get("csrf_token") or ""
    headers = {"Authorization": f"Bearer {token}", "X-CSRF-Token": csrf}
    me = client.get("/api/v1/auth/me", headers=headers).json()["data"]
    return me["id"], headers


def test_crisis_guard_handles_unaccented_and_ignores_benign_idioms():
    # Must trigger on accented & unaccented explicit self-harm signals
    for danger in [
        "tôi muốn tự tử",
        "toi muon tu tu",
        "khong muon song nua",
        "muon ket thuc cuoc doi",
        "toi dinh tu lam hai ban than",
    ]:
        has_signal, _ = CrisisService.detect_crisis_signal(danger)
        assert has_signal is True, f"Missed crisis: {danger}"

    # Must NOT false-trigger on everyday Vietnamese idioms
    for benign in [
        "Hôm nay làm việc mệt chết đi được",
        "Trưa nay đói chết mất thôi",
        "Xem clip hài cười chết luôn",
        "Nóng chết mất ngoài đường Sài Gòn",
        "Deadline dồn dập mệt gần chết",
    ]:
        has_signal, _ = CrisisService.detect_crisis_signal(benign)
        assert has_signal is False, f"False positive: {benign}"

    # Hotline message must not duplicate 115
    msg = _crisis_reply_text("tôi muốn tự tử") or ""
    assert "115 (Cấp cứu: 115)" not in msg


def test_community_content_safety_does_not_flag_victim_healing_and_uses_skip_crisis_check(monkeypatch):
    # Victim healing story should NOT be auto-flagged by heuristic regex
    is_toxic, _score, _reason = _heuristic_scan(
        "Hành trình chữa lành của mình",
        "Mình từng trải qua bạo lực gia đình hồi nhỏ và giờ đang học cách tự thương bản thân.",
    )
    assert is_toxic is False

    # Verify _gemini_scan passes skip_crisis_check=True so moderation prompt never trips crisis circuit breaker
    captured = {}

    class _FakeGemini(GeminiProvider):
        def __init__(self):
            pass

        def generate(
            self,
            system_prompt: str,
            context: str,
            user_message: str,
            *,
            history=None,
            skip_crisis_check: bool = False,
        ) -> str:
            captured["skip_crisis_check"] = skip_crisis_check
            return '{"is_toxic": false, "score": 8, "reason": "Nội dung an toàn."}'

    monkeypatch.setattr("app.services.ai_content_safety_service.get_ai_provider", lambda: _FakeGemini())
    res_ai = _gemini_scan(
        "Chia sẻ nhẹ",
        "Hôm nay đi dạo công viên thấy đầu óc thoáng hơn nhiều.",
    )
    assert captured.get("skip_crisis_check") is True
    assert res_ai is not None
    assert res_ai[0] is False


def test_cancel_reason_grader_uses_unified_provider(monkeypatch):
    called = {}

    class _FakeGemini(GeminiProvider):
        def __init__(self):
            pass

        def generate(
            self,
            system_prompt: str,
            context: str,
            user_message: str,
            *,
            history=None,
            skip_crisis_check: bool = False,
        ) -> str:
            called["skip_crisis_check"] = skip_crisis_check
            return '{"score": 90, "flag": "valid", "note": "Lý do sức khỏe chính đáng và báo sớm."}'

    monkeypatch.setattr(settings, "AI_PROVIDER", "gemini")
    monkeypatch.setattr(settings, "get_gemini_api_keys", lambda: ["fake-key"])
    monkeypatch.setattr("app.services.ai_provider.get_ai_provider", lambda: _FakeGemini())

    graded = grade_cancel_reason(
        reason="Bác sĩ có lịch cấp cứu đột xuất tại bệnh viện và đã báo trước 18 tiếng."
    )
    assert called.get("skip_crisis_check") is True
    assert graded["score"] == 90
    assert graded["flag"] == "valid"


def test_wellness_consent_is_opt_in_by_default():
    uid, _headers = _register_user("well_optin")
    db = SessionLocal()
    try:
        db.query(UserConsent).filter(
            UserConsent.user_id == uid,
            UserConsent.consent_type == "ai_sharing",
        ).delete()
        db.commit()
        consents = AdaptiveWellnessService._get_consents(db, uid)
        assert consents["ai_sharing"] is False
    finally:
        db.close()


def test_context_builder_daily_mood_dates_not_redacted_as_dob():
    uid, _headers = _register_user("ctx_dob")
    db = SessionLocal()
    try:
        db.add(
            DailyMood(
                user_id=uid,
                day=date(2026, 12, 10),
                score=-0.4,
                label=2,
                topics=["sleep"],
                session_count=1,
            )
        )
        db.commit()
        ctx = build_context(
            db,
            user_id=uid,
            session_id="ctx-dob-test-session",
            query_text="Mình hơi mệt hôm nay",
        )
        assert "[DOB]" not in ctx["text"]
        assert "Ngày 10/12" in ctx["text"]
    finally:
        db.close()


def test_vent_mode_chat_never_pushes_unsolicited_exercises():
    _uid, headers = _register_user("vent_mode")
    r_consent = client.put(
        "/api/v1/me/consents",
        headers=headers,
        json={"ai_sharing": {"accepted": True}},
    )
    assert r_consent.status_code == 200, r_consent.text
    r_create = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "vent"})
    assert r_create.status_code == 201, r_create.text
    sess = r_create.json()["data"]
    assert sess["mode"] == "vent"

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sess['id']}/messages",
        headers=headers,
        json={"content": "Hôm nay mình cực kỳ căng thẳng, mệt mỏi và mất ngủ, chỉ muốn xả ra thôi."},
    )
    assert r_msg.status_code in (200, 201), r_msg.text
    comp = r_msg.json()["data"]["companion_message"]
    assert "ai_sharing" not in (comp.get("content") or "")
    assert (comp.get("suggested_exercises") or []) == []


def test_deep_questions_marks_unmeasured_dimensions_null_instead_of_100_percent():
    _uid, headers = _register_user("deep_unm")
    client.put(
        "/api/v1/me/consents/ai_deep_questions",
        headers=headers,
        json={"granted": True},
    )
    r_start = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={"statement": "Mấy hôm nay mình rất căng thẳng vì deadline dồn dập nên khó ngủ."},
    )
    assert r_start.status_code in (200, 201), r_start.text
    start_data = r_start.json()["data"]
    sid = start_data["session_id"]

    r_a1 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={"option_code": start_data["question"]["options"][4]["option_code"]},
    )
    assert r_a1.status_code == 200
    q2 = r_a1.json()["data"]["question"]

    r_a2 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={"option_code": q2["options"][4]["option_code"], "finish_early": True},
    )
    assert r_a2.status_code == 200, r_a2.text
    result = r_a2.json()["data"]["result"]
    dims = result["dimensions"]
    unmeasured = [d for d in dims if d.get("measured_rounds", 0) == 0]
    assert len(unmeasured) >= 1
    for d in unmeasured:
        assert d["score_pct"] is None
        assert d["wellbeing_pct"] is None
        assert d["level"] == "unmeasured"


def test_stress_topic_unaccented_and_student_deadline_disambiguation():
    signals = extract_topic_signals_from_text(
        "minh bi mat ngu vi deadline do an tot nghiep cua sinh vien"
    )
    keys = {topic_key for topic_key, _dir, _delta in signals}
    assert "sleep" in keys
    assert "study" in keys
    assert "work" not in keys

    relief_signals = extract_topic_signals_from_text(
        "Hom nay minh het stress vi do an roi, do cang thang han"
    )
    assert any(direction == "relief" for _k, direction, _d in relief_signals)


def test_seed_50_knowledge_articles_api_filters_and_rag_retrieval():
    db = SessionLocal()
    try:
        created_1, _updated_1 = seed_default_knowledge_articles(db)
        assert created_1 == 50

        # Idempotent on second call
        created_2, updated_2 = seed_default_knowledge_articles(db)
        assert created_2 == 0
        assert updated_2 == 0

        # Verify RAG retrieves relevant sleep articles from the 50-article corpus
        sleep_hits = retrieve_relevant_knowledge(
            db,
            query_text="Mình cứ mất ngủ trằn trọc lúc 2 giờ sáng không ngủ được",
            topic_codes=["sleep"],
            limit=3,
        )
        assert len(sleep_hits) >= 1
        assert any(
            "ngủ" in (h["title"] + " " + h["excerpt"]).lower()
            for h in sleep_hits
        )

        # API filtering: all, vietnam (25), international (25), and detail endpoint
        r_all = client.get("/api/v1/knowledge?limit=100")
        assert r_all.status_code == 200
        all_items = r_all.json()["data"]
        assert len(all_items) >= 50

        r_vn = client.get("/api/v1/knowledge?limit=100&origin=vietnam")
        assert r_vn.status_code == 200
        vn_items = r_vn.json()["data"]
        assert len(vn_items) == 25
        assert all(it["origin"] == "vietnam" for it in vn_items)

        r_intl = client.get("/api/v1/knowledge?limit=100&origin=international")
        assert r_intl.status_code == 200
        intl_items = r_intl.json()["data"]
        assert len(intl_items) == 25
        assert all(it["origin"] == "international" for it in intl_items)

        r_detail = client.get("/api/v1/knowledge/intl-01-who-lam-dieu-quan-trong-khi-cang-thang")
        assert r_detail.status_code == 200
        detail = r_detail.json()["data"]
        assert detail["origin"] == "international"
        assert "WHO" in detail["source_name"]
        assert detail["reading_minutes"] >= 4
        assert (detail.get("cover_image_url") or "").startswith("https://")
        assert (detail.get("source_url") or "").startswith("https://")
        assert len(detail.get("body") or "") >= 3400
        assert all((it.get("cover_image_url") or "").startswith("https://") for it in all_items)
        seeded_rows = (
            db.query(KnowledgeArticle)
            .filter((KnowledgeArticle.slug.like("vn-%")) | (KnowledgeArticle.slug.like("intl-%")))
            .all()
        )
        assert len(seeded_rows) == 50
        assert all(len(row.body or "") >= 3400 for row in seeded_rows)
    finally:
        db.query(KnowledgeArticle).filter(
            (KnowledgeArticle.slug.like("vn-%")) | (KnowledgeArticle.slug.like("intl-%"))
        ).delete(synchronize_session=False)
        db.commit()
        db.close()
