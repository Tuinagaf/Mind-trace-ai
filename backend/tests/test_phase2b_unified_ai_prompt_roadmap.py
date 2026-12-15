"""End-to-end tests for Phase 2B upgrades:
1. Unified AI Companion (auto counsel <-> vent turn switching + legacy conversation recovery + in-chat roadmap prompt edit).
2. Prompt-based roadmap customization (`POST /api/v1/wellness/roadmap/customize`) & cover illustrations (`image_url`) on all Sáng/Trưa/Tối items.
3. Two weekly auto-recalibration thresholds (drop <= -10 -> ultra_gentle, rise >= +10 -> moderate).
4. Adding library exercise auto-sorts into Sáng/Trưa/Tối & keeps `suggested_outside_roadmap` strictly disjoint.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.encryption import encrypt_field
from app.core.security import create_access_token
from app.main import app
from app.models.base import generate_uuid
from app.models.companion import Conversation, DailyMood, Message
from app.models.privacy import UserConsent
from app.models.wellness import EmotionCheckin, WellnessPlan
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user_with_ai_consent(prefix: str) -> tuple[str, dict[str, str]]:
    email = f"{prefix}_{generate_uuid()[:8]}@example.com"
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
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_unified_companion_auto_vent_counsel_and_legacy_recovery():
    uid, headers = _create_user_with_ai_consent("unified_ai")

    # 1. Seed a legacy orphaned conversation + message with session_id=None
    legacy_cid = generate_uuid()
    db = SessionLocal()
    try:
        db.add(Conversation(id=legacy_cid, user_id=uid, title="Trò chuyện đồng hành cũ"))
        db.add(
            Message(
                conversation_id=legacy_cid,
                session_id=None,
                sender_type="user",
                content=encrypt_field("Tin nhắn cũ từ trước khi gộp phiên"),
                is_crisis_flag=False,
            )
        )
        db.commit()
    finally:
        db.close()

    # Listing with mode=counsel should automatically recover the legacy conversation and report message_count=1
    r_list = client.get("/api/v1/chat/sessions?mode=counsel&limit=20&offset=0", headers=headers)
    assert r_list.status_code == 200, r_list.text
    items = r_list.json()["data"]["items"]
    recovered = next((s for s in items if s["id"] == legacy_cid), None)
    assert recovered is not None, f"Legacy conversation not recovered: {items}"
    assert recovered["message_count"] == 1

    r_detail = client.get(f"/api/v1/chat/sessions/{legacy_cid}", headers=headers)
    assert r_detail.status_code == 200
    assert len(r_detail.json()["data"]["messages"]) == 1
    assert "Tin nhắn cũ" in r_detail.json()["data"]["messages"][0]["content"]

    # 2. Send a pure venting turn in the SAME unified session -> auto-switches to detected_tone='vent' without exercises
    r_vent = client.post(
        f"/api/v1/chat/sessions/{legacy_cid}/messages",
        headers=headers,
        json={"content": "Hôm nay bực quá, mình chỉ muốn xả cho nhẹ lòng thôi đừng khuyên gì nhé"},
    )
    assert r_vent.status_code == 201, r_vent.text
    vent_msg = r_vent.json()["data"]["companion_message"]
    assert vent_msg.get("detected_tone") == "vent"
    assert not vent_msg.get("suggested_exercises")

    # 3. Send a roadmap prompt-edit turn in the SAME unified session -> auto-switches back to 'counsel' & edits roadmap
    r_edit = client.post(
        f"/api/v1/chat/sessions/{legacy_cid}/messages",
        headers=headers,
        json={"content": "Sửa lộ trình giúp mình: đổi buổi tối sang bài tập nhẹ giúp dễ ngủ hơn"},
    )
    assert r_edit.status_code == 201, r_edit.text
    edit_msg = r_edit.json()["data"]["companion_message"]
    assert edit_msg.get("detected_tone") == "counsel"
    assert edit_msg.get("roadmap_updated") is True
    actions = edit_msg.get("suggested_actions") or []
    assert any(a.get("web_route") == "/wellness-plan" for a in actions)


def test_prompt_customize_images_slot_sorting_and_outside_suggestions():
    uid, headers = _create_user_with_ai_consent("roadmap_2b")

    # 1. Customize roadmap by prompt
    r_cust = client.post(
        "/api/v1/wellness/roadmap/customize",
        headers=headers,
        json={"prompt": "Buổi trưa mình bận họp nên giảm bài ngắn 3 phút, buổi tối đổi sang bài giúp ngủ ngon"},
    )
    assert r_cust.status_code == 200, r_cust.text
    body = r_cust.json()["data"]
    assert body.get("explanation_vi")
    roadmap = body["overview"]["roadmap"]
    assert roadmap["last_prompt_customization"] is not None

    # Every item across morning, midday, evening must have an image_url
    roadmap_ids: set[str] = set()
    for slot in roadmap["day"]["slots"]:
        assert len(slot["items"]) >= 1
        for item in slot["items"]:
            assert item.get("image_url"), f"Missing image_url on {item}"
            roadmap_ids.add(item["id"])

    # Suggested outside roadmap must NOT overlap with items inside Sáng/Trưa/Tối
    outside = roadmap.get("suggested_outside_roadmap") or []
    assert len(outside) > 0
    for rec in outside:
        assert rec["id"] not in roadmap_ids
        assert rec.get("image_url")
        assert rec.get("recommended_slot") in ("morning", "midday", "evening")

    # 2. Add a sleep exercise from library -> must automatically land in 'evening' slot
    r_add = client.post(
        "/api/v1/wellness/daily/activities/add",
        headers=headers,
        json={"activity_id": "breath_478_sleep"},
    )
    assert r_add.status_code == 200, r_add.text
    add_data = r_add.json()["data"]
    assert add_data["assigned_slot"] == "evening"
    evening_slot = next(s for s in add_data["overview"]["roadmap"]["day"]["slots"] if s["key"] == "evening")
    assert any(it["id"] == "breath_478_sleep" for it in evening_slot["items"])


def test_weekly_two_thresholds_auto_adjust_drop_and_rise():
    uid, headers = _create_user_with_ai_consent("weekly_2m")

    # Bootstrap plan
    r0 = client.get("/api/v1/wellness/plan", headers=headers)
    assert r0.status_code == 200
    assert r0.json()["data"]["roadmap"]["weekly_calibration"]["interval_days"] == 7

    # --- Case 1: Mốc Thấp (drop <= -10 điểm sau 7 ngày) -> tự động hạ tải ultra_gentle ---
    db = SessionLocal()
    try:
        plan = db.query(WellnessPlan).filter(WellnessPlan.user_id == uid).first()
        assert plan is not None
        np = dict(plan.needs_profile_json or {})
        np["roadmap_baseline_score"] = 80
        np["roadmap_baseline_at"] = (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()
        plan.needs_profile_json = np

        # Seed low mood & low energy check-in so overall_score drops sharply (< 55)
        db.add(
            DailyMood(
                user_id=uid,
                day=datetime.now(timezone.utc).date(),
                score=-0.8,
                label=1,
                session_count=1,
            )
        )
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=1,
                mood_label="Rất mệt mỏi",
                energy_level=1,
                stress_level=5,
                local_day=datetime.now(timezone.utc).date().isoformat(),
                tz_source="recorded",
            )
        )
        db.commit()
    finally:
        db.close()

    r_drop = client.post(
        "/api/v1/wellness/roadmap/weekly-evaluate",
        headers=headers,
        json={"force_check": False},
    )
    assert r_drop.status_code == 200, r_drop.text
    cal_drop = r_drop.json()["data"]["weekly_calibration"]
    assert cal_drop["status"] == "auto_adjusted_drop"
    assert cal_drop["last_adjustment"]["direction"] == "drop"
    assert cal_drop["last_adjustment"]["new_pace"] == "ultra_gentle"

    # --- Case 2: Mốc Cao (rise >= +10 điểm sau 7 ngày) -> tự động nâng cấp moderate ---
    db = SessionLocal()
    try:
        plan = db.query(WellnessPlan).filter(WellnessPlan.user_id == uid).first()
        assert plan is not None
        np = dict(plan.needs_profile_json or {})
        np["roadmap_baseline_score"] = 45
        np["roadmap_baseline_at"] = (datetime.now(timezone.utc) - timedelta(days=8)).isoformat()
        plan.needs_profile_json = np

        # Replace mood & check-ins with high positive scores
        db.query(DailyMood).filter(DailyMood.user_id == uid).delete()
        db.query(EmotionCheckin).filter(EmotionCheckin.user_id == uid).delete()
        db.add(
            DailyMood(
                user_id=uid,
                day=datetime.now(timezone.utc).date(),
                score=0.9,
                label=5,
                session_count=1,
            )
        )
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=5,
                mood_label="Rất thoải mái",
                energy_level=5,
                stress_level=1,
                local_day=datetime.now(timezone.utc).date().isoformat(),
                tz_source="recorded",
            )
        )
        db.commit()
    finally:
        db.close()

    r_rise = client.post(
        "/api/v1/wellness/roadmap/weekly-evaluate",
        headers=headers,
        json={"force_check": False},
    )
    assert r_rise.status_code == 200, r_rise.text
    cal_rise = r_rise.json()["data"]["weekly_calibration"]
    assert cal_rise["status"] == "auto_adjusted_rise"
    assert cal_rise["last_adjustment"]["direction"] == "rise"
    assert cal_rise["last_adjustment"]["new_pace"] == "moderate"
