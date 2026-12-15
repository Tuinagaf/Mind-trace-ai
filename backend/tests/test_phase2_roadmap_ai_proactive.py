"""End-to-end tests for Đợt 2:
1. Multi-horizon Sáng / Trưa / Tối • Ngày / Tuần / Tháng Wellness Roadmap + Everyday Lifestyle Activities.
2. AI Companion readiness gate (<40 -> clickable redirect cards, >=40 -> auto roadmap sync + CTA card).
3. Safe Community & Expert `#knowledge` RAG (filtering out unsafe/hidden/crisis posts).
4. Proactive AI Friend Check-in (opt-in consent, quiet hours, 24h anti-spam cooldown, personalized greeting).
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.clinical import ScreeningResult
from app.models.community import CommunityPost
from app.models.companion import DailyMood
from app.models.privacy import UserConsent
from app.models.wellness import EmotionCheckin
from app.repositories.user_repository import UserRepository
from app.services.community_rag import retrieve_safe_community_posts
from app.services.consent_service import ConsentService
from app.services.proactive_checkin_service import (
    PROACTIVE_CONSENT_KEY,
    run_proactive_checkin_sweep,
    send_proactive_checkin_if_due,
)

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user_with_ai_consent(prefix: str) -> tuple[str, dict]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"User {prefix}",
            is_verified=True,
        )
        db.add(UserConsent(user_id=u.id, consent_type="ai_sharing", accepted=True))
        db.add(UserConsent(user_id=u.id, consent_type="analytics", accepted=True))
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_multi_horizon_roadmap_and_lifestyle_completion():
    uid, headers = _create_user_with_ai_consent("roadmap_p2")

    r = client.get("/api/v1/wellness/plan?local_hour=9", headers=headers)
    assert r.status_code == 200, r.text
    data = r.json()["data"]
    roadmap = data.get("roadmap")
    assert roadmap is not None
    assert roadmap["active_slot"] == "morning"
    assert [s["key"] for s in roadmap["day"]["slots"]] == ["morning", "midday", "evening"]
    for slot in roadmap["day"]["slots"]:
        kinds = {it["kind"] for it in slot["items"]}
        assert "lifestyle" in kinds
        assert "exercise" in kinds

    assert len(roadmap["week"]["days"]) == 7
    assert any(d["is_today"] for d in roadmap["week"]["days"])
    assert len(roadmap["month"]["weeks"]) == 4
    assert 0 <= roadmap["overall"]["score"] <= 100
    assert roadmap["readiness"]["is_ready"] is False
    assert len(roadmap["readiness"]["missing_steps"]) >= 2

    # Mark an everyday lifestyle item completed
    morning_life = next(
        it for it in roadmap["day"]["slots"][0]["items"] if it["kind"] == "lifestyle"
    )
    r_fb = client.post(
        f"/api/v1/wellness/daily/activities/{morning_life['id']}/feedback",
        headers=headers,
        json={"outcome": "completed", "fit_rating": "helpful"},
    )
    assert r_fb.status_code == 200, r_fb.text
    updated_morning = r_fb.json()["data"]["overview"]["roadmap"]["day"]["slots"][0]["items"]
    matched = next(it for it in updated_morning if it["id"] == morning_life["id"])
    assert matched["status"] == "completed"


def test_companion_readiness_redirect_then_auto_roadmap():
    uid, headers = _create_user_with_ai_consent("comp_p2")

    # 1. Start session while user has 0 readiness data -> asking for roadmap returns clickable redirect cards
    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code in (200, 201), r_sess.text
    sid = r_sess.json()["data"]["id"]

    r_msg1 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Giúp mình sắp xếp lộ trình chăm sóc Sáng Trưa Tối hôm nay với"},
    )
    assert r_msg1.status_code in (200, 201), r_msg1.text
    ai_msg1 = r_msg1.json()["data"]["companion_message"]
    assert not ai_msg1.get("roadmap_updated")
    actions1 = ai_msg1.get("suggested_actions") or []
    assert len(actions1) >= 2
    routes1 = {a["web_route"] for a in actions1}
    assert "/dashboard" in routes1 or "/screening" in routes1

    # 2. Add check-in (+25) and screening (+25) -> readiness >= 40 -> AI auto-syncs roadmap & attaches CTA card
    db = SessionLocal()
    try:
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=3,
                mood_label="Hơi căng thẳng",
                energy_level=3,
                local_day=datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            )
        )
        db.add(
            ScreeningResult(
                user_id=uid,
                questionnaire_code="PHQ-4",
                score=4,
                max_score=12,
                severity_level="mild",
                interpretation="Mức nhẹ",
                is_crisis_signal=False,
            )
        )
        db.commit()
    finally:
        db.close()

    r_msg2 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Bây giờ tạo lộ trình Sáng Trưa Tối giảm áp lực công việc cho mình nhé"},
    )
    assert r_msg2.status_code in (200, 201), r_msg2.text
    ai_msg2 = r_msg2.json()["data"]["companion_message"]
    assert ai_msg2.get("roadmap_updated") is True
    actions2 = ai_msg2.get("suggested_actions") or []
    assert any(a["web_route"] == "/wellness-plan" for a in actions2)


def test_safe_community_rag_filters_unsafe_and_surfaces_safe_stories():
    uid, _ = _create_user_with_ai_consent("rag_comm")
    tag = f"ragtok{uuid.uuid4().hex[:6]}"
    db = SessionLocal()
    try:
        safe_peer = CommunityPost(
            author_id=uid,
            title=f"Vượt qua cảm giác áp lực deadline {tag}",
            content=f"Mình từng mất ngủ vì deadline {tag} nhưng sau khi chia nhỏ việc và đi bộ 15 phút buổi tối đã thấy nhẹ lòng hơn nhiều.",
            topic_code="study_work",
            approval_status="approved",
            is_hidden=False,
        )
        expert_post = CommunityPost(
            author_id=uid,
            title=f"Góc nhìn chuyên gia về nghỉ ngơi {tag}",
            content=f"Chuyên gia chia sẻ cách nhận diện sớm dấu hiệu quá tải {tag} và thiết lập ranh giới làm việc lành mạnh.",
            topic_code="knowledge",
            approval_status="approved",
            is_hidden=False,
        )
        unsafe_post = CommunityPost(
            author_id=uid,
            title=f"Bài nguy hiểm {tag}",
            content=f"Tôi muốn chết và tự hại vì deadline {tag} quá mệt mỏi không muốn sống nữa.",
            topic_code="talk",
            approval_status="approved",
            is_hidden=False,
        )
        pending_post = CommunityPost(
            author_id=uid,
            title=f"Bài chưa duyệt {tag}",
            content=f"Nội dung chưa được duyệt về áp lực {tag} không được phép trích dẫn.",
            topic_code="talk",
            approval_status="pending",
            is_hidden=False,
        )
        db.add_all([safe_peer, expert_post, unsafe_post, pending_post])
        db.commit()

        results = retrieve_safe_community_posts(db, query_text=f"áp lực deadline {tag}", limit=4)
        titles = [r["title"] for r in results]
        assert any("Góc nhìn chuyên gia" in t for t in titles)
        assert any("Vượt qua cảm giác áp lực" in t for t in titles)
        assert not any("Bài nguy hiểm" in t for t in titles)
        assert not any("Bài chưa duyệt" in t for t in titles)
    finally:
        db.close()


def test_proactive_ai_friend_checkin_consent_quiet_hours_and_cooldown():
    uid, headers = _create_user_with_ai_consent("proact_p2")
    daytime_utc = datetime(2026, 12, 15, 3, 0, 0, tzinfo=timezone.utc)  # 10:00 VN
    nighttime_utc = datetime(2026, 12, 15, 16, 0, 0, tzinfo=timezone.utc)  # 23:00 VN

    db = SessionLocal()
    try:
        # Low mood record triggers gentle_care proactive check-in
        db.add(
            DailyMood(
                user_id=uid,
                day=daytime_utc.date(),
                score=-0.6,
                label=2,
                session_count=1,
            )
        )
        db.commit()

        # 1. Opt-out by default -> never sends
        res_optout = send_proactive_checkin_if_due(db, uid, now=daytime_utc)
        assert res_optout["sent"] is False
        assert res_optout["reason"] == "opt_out"

        # 2. Enable opt-in consent via real API endpoint
        r_consent = client.put(
            f"/api/v1/me/consents/{PROACTIVE_CONSENT_KEY}",
            headers=headers,
            json={"granted": True},
        )
        assert r_consent.status_code == 200, r_consent.text
        db.expire_all()

        # 3. Quiet hours (23:00 VN) -> blocked
        res_quiet = send_proactive_checkin_if_due(db, uid, now=nighttime_utc)
        assert res_quiet["sent"] is False
        assert res_quiet["reason"] == "quiet_hours"

        # 4. Daytime (10:00 VN) -> sends 1 safe notification
        sent_cnt = run_proactive_checkin_sweep(db, now=daytime_utc)
        assert sent_cnt >= 1

        # 5. Immediate repeat -> blocked by 24h cooldown
        res_cool = send_proactive_checkin_if_due(db, uid, now=daytime_utc + timedelta(hours=2))
        assert res_cool["sent"] is False
        assert res_cool["reason"] == "cooldown"
    finally:
        db.close()

    # 6. Personalized greeting endpoint returns greeting + prompts + enabled=True
    r_greet = client.get("/api/v1/ai/proactive-greeting?local_hour=9", headers=headers)
    assert r_greet.status_code == 200, r_greet.text
    gdata = r_greet.json()["data"]
    assert gdata["enabled"] is True
    assert gdata["tone"] == "gentle_care"
    assert len(gdata["suggested_prompts"]) >= 2
