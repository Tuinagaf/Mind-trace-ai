"""Tests for AI Wellness Exercises Catalog (YouTube + Admin CRUD), Completion Encouragement,
Topic-Anchored Deep Analysis -> Wellness Schedule, and Companion Stress Exercise Sharing."""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.privacy import ConsentSetting
from app.repositories.consent_repository import ConsentRepository
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, *, roles=()):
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
        ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
        db.add(
            ConsentSetting(
                user_id=user.id,
                key="ai_deep_questions",
                granted=True,
                version="2026-11-29",
            )
        )
        for r in roles:
            grant_role(db, actor=None, user_id=user.id, role=r)
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_wellness_library_has_24_plus_exercises_with_youtube_videos_and_admin_crud():
    _uid, user_h = _make_user("wl_lib_user")
    _adm_uid, admin_h = _make_user("wl_lib_admin", roles=("ops_admin", "content_editor"))

    # 1. User fetches curated library (>= 24 exercises, all with video_url & target_audiences)
    r_lib = client.get("/api/v1/wellness/library", headers=user_h)
    assert r_lib.status_code == 200, r_lib.text
    items = r_lib.json()["data"]["items"]
    assert len(items) >= 24
    assert all(it.get("video_url") for it in items)
    assert all(isinstance(it.get("guide_steps"), list) and len(it["guide_steps"]) >= 3 for it in items)
    assert all(isinstance(it.get("target_audiences"), list) and len(it["target_audiences"]) >= 1 for it in items)

    # 2. Admin creates a new exercise with YouTube URL
    custom_id = f"custom_ex_{uuid.uuid4().hex[:6]}"
    r_create = client.post(
        "/api/v1/admin/wellness-exercises",
        headers=admin_h,
        json={
            "id": custom_id,
            "title": "Thở thư giãn vai gáy cho sinh viên ôn thi",
            "category": "focus_study",
            "duration_minutes": 6,
            "energy_required": "low",
            "intensity": "gentle",
            "target_audiences": ["Sinh viên", "Học sinh"],
            "needs_tags": ["calm_mind", "daily_rhythm"],
            "short_description": "Bài tập giúp xả căng vai gáy và hồi phục sự tập trung sau 1 giờ học.",
            "guide_steps": ["Ngồi thẳng lưng", "Xoay vai 5 vòng", "Thở chậm 4-4-6"],
            "video_url": "https://youtu.be/aNXKjGFUlMs",
        },
    )
    assert r_create.status_code == 201, r_create.text
    created = r_create.json()["data"]
    assert created["id"] == custom_id
    assert created["video_url"] == "https://www.youtube.com/watch?v=aNXKjGFUlMs"

    # 3. Admin updates video_url later
    r_patch = client.patch(
        f"/api/v1/admin/wellness-exercises/{custom_id}",
        headers=admin_h,
        json={"video_url": "https://www.youtube.com/watch?v=tEmt1Znux58"},
    )
    assert r_patch.status_code == 200, r_patch.text
    assert r_patch.json()["data"]["video_url"] == "https://www.youtube.com/watch?v=tEmt1Znux58"

    # 4. Invalid non-YouTube URL rejected with 422
    r_bad = client.patch(
        f"/api/v1/admin/wellness-exercises/{custom_id}",
        headers=admin_h,
        json={"video_url": "https://evil.example.com/video.mp4"},
    )
    assert r_bad.status_code == 422

    # 5. User sees newly created exercise in /wellness/library
    r_lib2 = client.get("/api/v1/wellness/library", headers=user_h)
    assert any(it["id"] == custom_id for it in r_lib2.json()["data"]["items"])

    # 6. Admin disables exercise -> hidden from user library
    r_del = client.delete(f"/api/v1/admin/wellness-exercises/{custom_id}", headers=admin_h)
    assert r_del.status_code == 200
    r_lib3 = client.get("/api/v1/wellness/library", headers=user_h)
    assert not any(it["id"] == custom_id for it in r_lib3.json()["data"]["items"])


def test_wellness_completion_returns_overview_encouragement_and_next_recommendations():
    _uid, headers = _make_user("wl_complete")
    r_plan = client.get("/api/v1/wellness/plan", headers=headers)
    assert r_plan.status_code == 200
    activities = r_plan.json()["data"]["daily_plan"]["activities"]
    assert len(activities) >= 1
    first_act = activities[0]
    assert first_act.get("description_vi")
    assert first_act.get("video_url")

    # Complete activity -> MUST return overview (no blank page!), encouragement_vi & next_recommendations
    r_fb = client.post(
        f"/api/v1/wellness/daily/activities/{first_act['id']}/feedback",
        headers=headers,
        json={"outcome": "completed", "fit_rating": "helpful"},
    )
    assert r_fb.status_code == 200, r_fb.text
    fb_data = r_fb.json()["data"]
    assert "overview" in fb_data and fb_data["overview"] is not None
    assert fb_data["encouragement_vi"]
    assert fb_data["completed_today_count"] >= 1
    assert isinstance(fb_data["next_recommendations"], list) and len(fb_data["next_recommendations"]) >= 1

    # Add a recommended activity directly to today's plan
    rec_id = fb_data["next_recommendations"][0]["id"]
    r_add = client.post(
        "/api/v1/wellness/daily/activities/add",
        headers=headers,
        json={"activity_id": rec_id},
    )
    assert r_add.status_code == 200, r_add.text
    added_ids = [a["id"] for a in r_add.json()["data"]["overview"]["daily_plan"]["activities"]]
    assert rec_id in added_ids


def test_deep_analysis_topic_anchored_questions_and_schedule_into_wellness_plan():
    _uid, headers = _make_user("deep_sched")

    # Start with a clear topic: work deadline & sleep
    r_start = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={"statement": "Mấy tuần nay mình áp lực công việc, deadline dồn dập nên tối về cứ mất ngủ."},
    )
    assert r_start.status_code in (200, 201), r_start.text
    start_data = r_start.json()["data"]
    sid = start_data["session_id"]
    q1_text = (start_data["question"]["question_vi"] + " " + start_data["question"]["empathy_vi"]).lower()
    assert any(kw in q1_text for kw in ("công việc", "deadline", "ngủ", "áp lực"))

    # Answer 2 rounds and finish early
    r_a1 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={"option_code": start_data["question"]["options"][3]["option_code"]},
    )
    assert r_a1.status_code == 200
    q2 = r_a1.json()["data"]["question"]

    r_a2 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={"option_code": q2["options"][3]["option_code"], "finish_early": True},
    )
    assert r_a2.status_code == 200
    result = r_a2.json()["data"]["result"]
    sched = result.get("recommended_schedule")
    assert sched is not None
    assert len(sched["items"]) >= 2
    assert len(sched["activity_ids"]) >= 2

    # Schedule directly into /wellness-plan
    r_sched = client.post(
        "/api/v1/wellness/schedule-from-analysis",
        headers=headers,
        json={
            "focus_areas": sched["focus_areas"],
            "activity_ids": sched["activity_ids"],
            "preferred_pace": sched["preferred_pace"],
            "daily_time_minutes": sched["daily_time_minutes"],
            "analysis_summary": result.get("summary"),
        },
    )
    assert r_sched.status_code == 200, r_sched.text
    scheduled_ids = [a["id"] for a in r_sched.json()["data"]["overview"]["daily_plan"]["activities"]]
    assert sched["activity_ids"][0] in scheduled_ids


def test_companion_shares_wellness_exercises_when_user_is_stressed_and_rotates_on_403(monkeypatch):
    import httpx
    from app.core.config import settings
    from app.services.ai_provider import GeminiProvider

    # 1. Verify GeminiProvider rotates on 403/401 as well as 429
    provider = GeminiProvider(
        api_keys=["BAD_403_KEY", "GOOD_200_KEY"],
        model="gemini-2.5-flash-lite",
        base_url="https://example.invalid/v1beta",
    )
    tried = []

    class _FakeResp:
        def __init__(self, code: int, text: str = ""):
            self.status_code = code
            self._text = text

        def json(self):
            return {"candidates": [{"content": {"parts": [{"text": self._text}]}}]}

    real_post = httpx.Client.post

    def _fake_post(self, url, *args, **kwargs):
        if ":generateContent" in str(url):
            k = (kwargs.get("headers") or {}).get("x-goog-api-key")
            tried.append(k)
            if k == "BAD_403_KEY":
                return _FakeResp(403)
            return _FakeResp(200, "Phản hồi thành công từ khóa dự phòng.")
        return real_post(self, url, *args, **kwargs)

    monkeypatch.setattr(httpx.Client, "post", _fake_post)
    out = provider.generate("sys", "ctx", "Chào bạn")
    assert out == "Phản hồi thành công từ khóa dự phòng."
    assert tried == ["BAD_403_KEY", "GOOD_200_KEY"]

    # 2. Companion chat shares wellness exercises when user mentions stress/insomnia
    monkeypatch.setattr(settings, "AI_PROVIDER", "mock")
    _uid, headers = _make_user("comp_share")
    r_sess = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    r_msg = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Hôm nay mình căng thẳng công việc và mất ngủ quá."},
    )
    assert r_msg.status_code in (200, 201), r_msg.text
    comp_msg = r_msg.json()["data"]["companion_message"]
    assert "__WELLNESS_SHARE__" not in comp_msg["content"]
    assert isinstance(comp_msg.get("suggested_exercises"), list)
    assert len(comp_msg["suggested_exercises"]) >= 1
    assert comp_msg["suggested_exercises"][0].get("video_url")

    # Reloading session detail preserves parsed suggested_exercises cleanly
    r_det = client.get(f"/api/v1/chat/sessions/{sid}", headers=headers)
    assert r_det.status_code == 200
    reloaded_comp = r_det.json()["data"]["messages"][-1]
    assert "__WELLNESS_SHARE__" not in reloaded_comp["content"]
    assert len(reloaded_comp.get("suggested_exercises") or []) == 1

    # 3. Natural restraint: immediately sending another stressed message respects cooldown (no spam)
    r_msg2 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Mình vẫn còn hơi áp lực vì deadline tuần này."},
    )
    assert r_msg2.status_code in (200, 201), r_msg2.text
    comp_msg2 = r_msg2.json()["data"]["companion_message"]
    assert not comp_msg2.get("suggested_exercises")

    # 4. Explicit user request for an exercise ALWAYS returns clickable suggested_exercises even during cooldown
    r_msg3 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": "Bạn có bài tập thở nào giúp mình thư giãn ngay không?"},
    )
    assert r_msg3.status_code in (200, 201), r_msg3.text
    comp_msg3 = r_msg3.json()["data"]["companion_message"]
    assert len(comp_msg3.get("suggested_exercises") or []) >= 1
