"""Comprehensive tests for upgraded AI emotion analysis, auto-closed session insights,
expert application/appeal notifications, appointment cancellation notifications,
and hardened VIP order lifecycle."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import json
import uuid

from fastapi.testclient import TestClient
import httpx

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.companion import SessionInsight
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.system import Notification
from app.repositories.user_repository import UserRepository
from app.services import ai_provider
from app.services.ai_providers.gemini_stub import GeminiRestProvider
from app.services.ai_service import AIService

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, roles: list[str] | None = None):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"User {prefix}",
            is_verified=True,
        )
        db.flush()
        for r in roles or []:
            db.add(UserRole(user_id=user.id, role=r))
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_ai_emotion_analysis_uses_real_llm_json_and_gracefully_falls_back(monkeypatch):
    class FakeGeminiProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            return (
                "```json\n"
                + json.dumps(
                    {
                        "sentiment": "mixed",
                        "emotions": [
                            {"name": "Lo âu công việc", "confidence": 0.84},
                            {"name": "Hy vọng cải thiện", "confidence": 0.62},
                        ],
                        "topics": ["Công việc", "Giấc ngủ"],
                        "stress_signals": ["Khó thả lỏng buổi tối"],
                        "summary": "Bạn đang cảm thấy vừa áp lực công việc vừa giữ được kỳ vọng tích cực.",
                        "supportive_response": "Hãy thử dành 10 phút hít thở chậm trước khi ngủ để cơ thể thả lỏng hơn nhé.",
                    },
                    ensure_ascii=False,
                )
                + "\n```"
            )

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: FakeGeminiProvider())
    res = AIService.analyze_emotion("Mình vừa áp lực deadline nhưng vẫn vui vì đồng đội hỗ trợ.")
    assert res["is_mock"] is False
    assert res["sentiment"] == "mixed"
    assert len(res["emotions"]) == 2
    assert res["emotions"][0]["name"] == "Lo âu công việc"
    assert res["topics"] == ["Công việc", "Giấc ngủ"]
    assert res["stress_signals"] == ["Khó thả lỏng buổi tối"]

    # When provider returns safe fallback, falls back to mock gracefully with is_mock=True
    class SafeFallbackProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            return ai_provider._SAFE_FALLBACK_REPLY

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: SafeFallbackProvider())
    fallback = AIService.analyze_emotion("Hôm nay mình rất vui nhưng hơi mệt vì công việc nhiều.")
    assert fallback["is_mock"] is True
    assert fallback["sentiment"] == "mixed"
    assert "Công việc & Hiệu suất" in fallback["topics"]


def test_gemini_rest_provider_rotates_on_429_when_multiple_keys_configured(monkeypatch):
    from app.core.config import settings

    seen_keys: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        k = request.headers.get("x-goog-api-key", "")
        seen_keys.append(k)
        if k == "KEY_ONE_TEST":
            return httpx.Response(429, json={"error": {"message": "quota"}})
        return httpx.Response(
            200,
            json={"candidates": [{"content": {"parts": [{"text": "Phản hồi từ khóa 2"}]}}]},
        )

    monkeypatch.setattr(settings, "get_gemini_api_keys", lambda: ["KEY_ONE_TEST", "KEY_TWO_TEST"])
    provider = GeminiRestProvider(
        gemini_enabled=True,
        d04_approved=True,
        transport=httpx.MockTransport(handler),
    )
    out = provider.generate(task_type="chat", prompt="Xin chào", context=[])
    assert out == "Phản hồi từ khóa 2"
    assert seen_keys == ["KEY_ONE_TEST", "KEY_TWO_TEST"]


def test_creating_new_chat_session_analyzes_nonempty_auto_closed_session():
    uid, headers = _make_user("auto_close_ai")
    r1 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r1.status_code == 201
    sid1 = r1.json()["data"]["id"]

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sid1}/messages",
        headers=headers,
        json={"content": "Hôm nay mình thấy áp lực công việc và hơi mất ngủ."},
    )
    assert r_msg.status_code in (200, 201)

    # Opening a new counsel session auto-closes sid1 AND generates SessionInsight automatically
    r2 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r2.status_code == 201

    db = SessionLocal()
    try:
        insight = db.query(SessionInsight).filter(SessionInsight.session_id == sid1).first()
        assert insight is not None
        assert insight.user_id == uid
        assert "work" in (insight.topics or []) or "sleep" in (insight.topics or [])
    finally:
        db.close()


def test_expert_application_and_reregistered_appeal_notifications():
    admin1_uid, h_admin1 = _make_user("ord_admin1", roles=["ops_admin", "expert_reviewer"])
    admin2_uid, h_admin2 = _make_user("ord_admin2", roles=["ops_admin"])
    applicant_uid, h_applicant = _make_user("ord_expert")

    # 1. Applicant submits application -> admins notified
    reg_payload = {
        "title": "ThS. Tâm lý Ứng dụng",
        "bio": "Kinh nghiệm tham vấn cá nhân",
        "hourly_rate": "500k",
        "specializations": ["Lo âu", "Giấc ngủ"],
        "license_number": "LIC-2026-001",
        "issuing_authority": "Hội Tâm lý",
        "specialization_text": "Tham vấn CBT và quản trị căng thẳng",
        "education": "Thạc sĩ Tâm lý học lâm sàng",
        "experience_years": 5,
        "workplace": "Phòng tham vấn Mind Trace",
        "introduction": "Đồng hành lắng nghe và hỗ trợ sức khỏe tinh thần cá nhân.",
    }
    r_reg = client.post("/api/v1/professionals/register", headers=h_applicant, json=reg_payload)
    assert r_reg.status_code == 201
    pro_id = r_reg.json()["data"]["professional_id"]

    db = SessionLocal()
    try:
        admin_notifs = (
            db.query(Notification)
            .filter(Notification.user_id == admin1_uid, Notification.title == "Hồ sơ chuyên gia mới")
            .all()
        )
        assert len(admin_notifs) >= 1
    finally:
        db.close()

    # 2. Admin rejects -> applicant notified
    r_rej = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=h_admin1,
        json={"decision": "rejected", "reason": "Thiếu bản scan chứng chỉ rõ nét."},
    )
    assert r_rej.status_code == 200

    # 3. Applicant re-registers -> new pending verification created; admin approves -> applicant notified
    r_reg2 = client.post("/api/v1/professionals/register", headers=h_applicant, json=reg_payload)
    assert r_reg2.status_code == 201
    r_app = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=h_admin1,
        json={"decision": "approved"},
    )
    assert r_app.status_code == 200

    # 4. Admin1 suspends -> Applicant appeals (must pick LATEST verification, NOT old rejected one!)
    r_sus = client.post(
        f"/api/v1/admin/experts/{pro_id}/suspend",
        headers=h_admin1,
        json={"reason": "Cần rà soát lại thông tin hành nghề định kỳ."},
    )
    assert r_sus.status_code == 200

    r_appeal = client.post(
        "/api/v1/professionals/me/appeal",
        headers=h_applicant,
        json={"text": "Em đã bổ sung đầy đủ giấy tờ xác minh mới nhất, kính mong duyệt lại."},
    )
    assert r_appeal.status_code == 200

    # 5. Admin2 overturns appeal -> applicant notified & restored
    r_dec = client.post(
        f"/api/v1/admin/experts/{pro_id}/appeal-decision",
        headers=h_admin2,
        json={"decision": "overturned"},
    )
    assert r_dec.status_code == 200
    assert r_dec.json()["data"]["status"] == "approved"

    db = SessionLocal()
    try:
        app_titles = {
            n.title for n in db.query(Notification).filter(Notification.user_id == applicant_uid).all()
        }
        assert "Cập nhật hồ sơ chuyên gia" in app_titles
        assert "Hồ sơ chuyên gia đã được duyệt" in app_titles
        assert "Kết quả kháng nghị hồ sơ" in app_titles

        admin2_titles = {
            n.title for n in db.query(Notification).filter(Notification.user_id == admin2_uid).all()
        }
        assert "Đơn kháng nghị chuyên gia mới" in admin2_titles
    finally:
        db.close()


def test_vip_order_hardening_cancel_cumulative_expiry_and_admin_review():
    admin_uid, h_admin = _make_user("vip_ops_admin", roles=["ops_admin"])
    user_uid, h_user = _make_user("vip_buyer")

    # 1. Create order #1 & pay via simulate-payment -> paid; 2nd payment -> 409
    o1 = client.post("/api/v1/vip/orders", headers=h_user, json={"plan_code": "monthly"}).json()["data"]
    p1 = client.post("/api/v1/vip/simulate-payment", headers=h_user, json={"order_id": o1["order_id"]})
    assert p1.status_code == 200
    exp1 = datetime.fromisoformat(p1.json()["data"]["expires_at"])

    p1_dup = client.post("/api/v1/vip/simulate-payment", headers=h_user, json={"order_id": o1["order_id"]})
    assert p1_dup.status_code == 409

    # 2. Create order #2 & admin approves -> expiry extends cumulatively by 30 more days + Audit Log
    o2 = client.post("/api/v1/vip/orders", headers=h_user, json={"plan_code": "monthly"}).json()["data"]
    r_adm = client.post(
        f"/api/v1/admin/vip/orders/{o2['order_id']}/review",
        headers=h_admin,
        json={"decision": "paid"},
    )
    assert r_adm.status_code == 200
    exp2 = datetime.fromisoformat(r_adm.json()["data"]["expires_at"])
    assert (exp2 - exp1) >= timedelta(days=29)

    # 3. Create order #3 & user cancels -> cancelled; cannot pay cancelled order (409)
    o3 = client.post("/api/v1/vip/orders", headers=h_user, json={"plan_code": "quarterly"}).json()["data"]
    r_cancel = client.post(f"/api/v1/vip/orders/{o3['order_id']}/cancel", headers=h_user)
    assert r_cancel.status_code == 200
    assert r_cancel.json()["data"]["status"] == "cancelled"

    p3 = client.post("/api/v1/vip/simulate-payment", headers=h_user, json={"order_id": o3["order_id"]})
    assert p3.status_code == 409

    db = SessionLocal()
    try:
        audit = (
            db.query(AdminAuditLog)
            .filter(AdminAuditLog.actor_user_id == admin_uid, AdminAuditLog.action == "vip_order_review")
            .first()
        )
        assert audit is not None
        notif_titles = {
            n.title for n in db.query(Notification).filter(Notification.user_id == user_uid).all()
        }
        assert "Kích hoạt gói thành viên" in notif_titles
        assert "Hủy đơn hàng thành viên" in notif_titles
    finally:
        db.close()
