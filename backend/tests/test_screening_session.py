"""Tests for /api/v1/chat/screening (guided screening session, 5+ options, per-session result)."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.companion import UserMemory
from app.models.professional import Professional, ProfessionalVerification
from app.models.system import Notification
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
            full_name=f"Expert {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _seed_verified_professional(prefix: str):
    uid, _ = _make_user(prefix)
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title="Chuyên gia tham vấn",
            bio="Kinh nghiệm tham vấn tâm lý.",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=True,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                professional_id=pro.id,
                license_number="LIC-SCREEN-SECRET-999",
                issuing_authority="Bộ Y Tế",
                verification_status="approved",
            )
        )
        db.commit()
        return pro.id
    finally:
        db.close()


def test_screening_auth_401_other_user_404_and_invalid_option_422():
    assert client.post("/api/v1/chat/screening/sessions").status_code == 401

    _, h1 = _make_user("scr_u1")
    _, h2 = _make_user("scr_u2")

    r_start = client.post("/api/v1/chat/screening/sessions", headers=h1)
    assert r_start.status_code == 201
    data = r_start.json()["data"]
    sid = data["session"]["id"]
    q1 = data["question"]
    assert len(q1["options"]) >= 5

    # Result before completion -> 404
    assert client.get(f"/api/v1/chat/screening/sessions/{sid}/result", headers=h1).status_code == 404

    # Other user -> 404
    assert (
        client.post(
            f"/api/v1/chat/screening/sessions/{sid}/answer",
            headers=h2,
            json={"item_code": q1["item_code"], "option_code": q1["options"][0]["option_code"]},
        ).status_code
        == 404
    )
    assert client.get(f"/api/v1/chat/screening/sessions/{sid}/result", headers=h2).status_code == 404

    # Invalid option_code -> 422
    assert (
        client.post(
            f"/api/v1/chat/screening/sessions/{sid}/answer",
            headers=h1,
            json={"item_code": q1["item_code"], "option_code": "INVALID_OPT"},
        ).status_code
        == 422
    )


def test_screening_overwrite_same_item_elevated_flow_hook_and_no_memory_or_notif(monkeypatch):
    from app.models.companion import ScreeningAnswer
    from app.services import chat_session_service

    hook_calls = []
    orig_enqueue = chat_session_service.enqueue_session_analysis

    def _spy_enqueue(sid: str):
        hook_calls.append(sid)
        return orig_enqueue(sid)

    monkeypatch.setattr(chat_session_service, "enqueue_session_analysis", _spy_enqueue)

    _seed_verified_professional("scr_pro_verified")
    uid, headers = _make_user("scr_elev")

    r_start = client.post("/api/v1/chat/screening/sessions", headers=headers)
    assert r_start.status_code == 201
    sid = r_start.json()["data"]["session"]["id"]
    q = r_start.json()["data"]["question"]
    assert len(q["options"]) >= 5

    # Answer the same item twice -> must overwrite (only 1 row in screening_answers)
    r_dup1 = client.post(
        f"/api/v1/chat/screening/sessions/{sid}/answer",
        headers=headers,
        json={"item_code": q["item_code"], "option_code": q["options"][0]["option_code"]},
    )
    assert r_dup1.status_code == 200
    assert r_dup1.json()["data"]["completed"] is False

    # Pick highest-score option (last option) for the same first item
    r_dup2 = client.post(
        f"/api/v1/chat/screening/sessions/{sid}/answer",
        headers=headers,
        json={"item_code": q["item_code"], "option_code": q["options"][-1]["option_code"]},
    )
    assert r_dup2.status_code == 200
    assert r_dup2.json()["data"]["completed"] is False

    db = SessionLocal()
    try:
        cnt = (
            db.query(ScreeningAnswer)
            .filter(ScreeningAnswer.session_id == sid, ScreeningAnswer.item_code == q["item_code"])
            .count()
        )
        assert cnt == 1
    finally:
        db.close()

    # Complete remaining 4 distinct items with highest score -> total 5 distinct items -> closes session
    next_q = r_dup2.json()["data"]["next_question"]
    last_resp = None
    for _ in range(4):
        assert len(next_q["options"]) >= 5
        last_resp = client.post(
            f"/api/v1/chat/screening/sessions/{sid}/answer",
            headers=headers,
            json={"item_code": next_q["item_code"], "option_code": next_q["options"][-1]["option_code"]},
        )
        assert last_resp.status_code == 200
        body_data = last_resp.json()["data"]
        if body_data["completed"]:
            break
        next_q = body_data["next_question"]

    assert last_resp is not None
    done_data = last_resp.json()["data"]
    assert done_data["completed"] is True
    assert done_data["session"]["status"] == "closed"
    assert sid in hook_calls

    result = done_data["result"]
    assert result["level_code"] == "elevated"
    assert result["referral_recommended"] is True
    assert (
        result["message"]
        == "Chỉ số của bạn ở một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. Bạn nên trao đổi với chuyên gia."
    )
    assert isinstance(result["suggested_professionals"], list)
    assert len(result["suggested_professionals"]) >= 1
    raw_res = json.dumps(result)
    assert "LIC-SCREEN-SECRET-999" not in raw_res
    assert "issuing_authority" not in raw_res

    # GET /result returns same result
    r_get = client.get(f"/api/v1/chat/screening/sessions/{sid}/result", headers=headers)
    assert r_get.status_code == 200
    assert r_get.json()["data"]["level_code"] == "elevated"

    # Answering after closed -> 409
    assert (
        client.post(
            f"/api/v1/chat/screening/sessions/{sid}/answer",
            headers=headers,
            json={"item_code": q["item_code"], "option_code": q["options"][0]["option_code"]},
        ).status_code
        == 409
    )

    # Result must NOT appear in user_memory or notifications
    db = SessionLocal()
    try:
        assert db.query(UserMemory).filter(UserMemory.user_id == uid).count() == 0
        assert db.query(Notification).filter(Notification.user_id == uid).count() == 0
    finally:
        db.close()


def test_screening_low_score_has_no_elevated_message():
    _, headers = _make_user("scr_low")
    r_start = client.post("/api/v1/chat/screening/sessions", headers=headers)
    assert r_start.status_code == 201
    sid = r_start.json()["data"]["session"]["id"]
    q = r_start.json()["data"]["question"]

    done_data = None
    for _ in range(5):
        assert len(q["options"]) >= 5
        r_ans = client.post(
            f"/api/v1/chat/screening/sessions/{sid}/answer",
            headers=headers,
            json={"item_code": q["item_code"], "option_code": q["options"][0]["option_code"]},
        )
        assert r_ans.status_code == 200
        d = r_ans.json()["data"]
        if d["completed"]:
            done_data = d
            break
        q = d["next_question"]

    assert done_data is not None
    result = done_data["result"]
    assert result["level_code"] == "low"
    assert result["referral_recommended"] is False
    assert result.get("message") is None
