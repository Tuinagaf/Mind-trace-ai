"""TDD tests for Đợt 2: Multi-signal Wellness Signal Aggregator & Decision Engine.

Covers every priority branch, consent gating, activity preference learning,
graceful degradation when sources are missing, and /api/v1/wellness/plan integration.
"""

from datetime import date, datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models.companion import DailyMood
from app.models.models import ScreeningResult
from app.models.privacy import ConsentSetting
from app.models.wellness import EmotionCheckin, WellnessActivityFeedback
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPass123!"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Signal Tester"},
    )
    assert reg.status_code == 201
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        uid = user.id
    finally:
        db.close()
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _set_consent(user_id: str, key: str, granted: bool):
    db = SessionLocal()
    try:
        row = (
            db.query(ConsentSetting)
            .filter(ConsentSetting.user_id == user_id, ConsentSetting.key == key)
            .first()
        )
        if row is None:
            row = ConsentSetting(user_id=user_id, key=key, granted=granted, version="2026-11-29")
            db.add(row)
        else:
            row.granted = granted
        db.commit()
    finally:
        db.close()


def _today_vn_str() -> str:
    vn_tz = timezone(timedelta(hours=7))
    return datetime.now(timezone.utc).astimezone(vn_tz).strftime("%Y-%m-%d")


def test_elevated_screening_with_consent_wins_and_never_increases_intensity():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_screen_elev")
    _set_consent(uid, "personal_mood_view", True)

    db = SessionLocal()
    try:
        # High mood, high energy, 100% completion — yet screening is severe!
        today = date.today()
        for i in range(5):
            db.add(
                DailyMood(
                    user_id=uid,
                    day=today - timedelta(days=i),
                    score=0.5,
                    label=4,
                    session_count=1,
                    topics=[],
                )
            )
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=5,
                mood_label="Vui vẻ",
                energy_level=5,
                local_day=_today_vn_str(),
                slot_label="morning",
            )
        )
        for i in range(5):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="breath_box_2m",
                    activity_title="Thở hộp 2 phút",
                    outcome="completed",
                    fit_rating="helpful",
                )
            )
        db.add(
            ScreeningResult(
                user_id=uid,
                questionnaire_code="DASS-21",
                score=70,
                max_score=126,
                severity_level="severe",
                interpretation="Mức căng thẳng cao",
                recommendations_json="[]",
                is_crisis_signal=False,
            )
        )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert decision["decision"] == "reduce_and_suggest_expert"
    assert decision["recommend_expert"] is True
    assert decision["recommended_pace"] == "ultra_gentle"
    assert decision["recommend_low_energy"] is True
    assert any(s["source"] == "screening" and s["status"] == "elevated" for s in decision["signals_used"])
    assert decision["non_diagnostic_notice_vi"]


def test_screening_skipped_when_consent_not_granted():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_no_consent")
    _set_consent(uid, "personal_mood_view", False)

    db = SessionLocal()
    try:
        db.add(
            ScreeningResult(
                user_id=uid,
                questionnaire_code="DASS-21",
                score=84,
                max_score=126,
                severity_level="extremely_severe",
                interpretation="Rất nặng",
                recommendations_json="[]",
                is_crisis_signal=False,
            )
        )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert signals["screening"]["status"] == "consent_skipped"
    assert decision["decision"] == "keep_current"
    assert decision["recommend_expert"] is False


def test_declining_daily_mood_and_low_energy_today_triggers_lower_intensity():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_low_energy")
    db = SessionLocal()
    try:
        today = date.today()
        # Declining 7-day trend in real mood_service scale: score in [-1, 1], label in 1..5
        mood_series = [(0.5, 4), (0.4, 4), (0.0, 3), (-0.3, 2), (-0.5, 2), (-0.8, 1)]
        for idx, (sc, lbl) in enumerate(mood_series):
            db.add(
                DailyMood(
                    user_id=uid,
                    day=today - timedelta(days=len(mood_series) - 1 - idx),
                    score=sc,
                    label=lbl,
                    session_count=1,
                    topics=[],
                )
            )
        # 2 check-ins today with low energy
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=2,
                mood_label="Mệt mỏi",
                energy_level=2,
                local_day=_today_vn_str(),
                slot_label="morning",
            )
        )
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=2,
                mood_label="Căng thẳng",
                energy_level=1,
                local_day=_today_vn_str(),
                slot_label="evening",
            )
        )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert decision["decision"] == "lower_intensity"
    assert decision["recommend_low_energy"] is True
    assert "năng lượng" in decision["reason_vi"].lower()
    assert "cảm xúc" in decision["reason_vi"].lower()
    sources = {s["source"] for s in decision["signals_used"]}
    assert "daily_mood" in sources
    assert "today_checkin" in sources


def test_low_completion_rate_reduces_activity_count_and_learns_preferences():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_low_comp")
    db = SessionLocal()
    try:
        # 2 completed breathing/grounding, 4 skipped body/journal -> 33% completion
        for _ in range(2):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="breath_box_2m",
                    activity_title="Thở hộp 2 phút",
                    outcome="completed",
                    fit_rating="helpful",
                )
            )
        for _ in range(4):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="walk_mindful_10m",
                    activity_title="Đi bộ chánh niệm 10 phút",
                    outcome="skipped",
                    fit_rating="too_hard",
                )
            )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert decision["decision"] == "reduce_activity_count"
    assert "breathing" in decision["preferred_categories"]
    assert "movement" in decision["avoid_categories"]


def test_stable_and_consistent_completion_offers_gentle_step_up():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_step_up")
    db = SessionLocal()
    try:
        today = date.today()
        for i in range(4):
            db.add(
                DailyMood(
                    user_id=uid,
                    day=today - timedelta(days=i),
                    score=0.45,
                    label=4,
                    session_count=1,
                    topics=[],
                )
            )
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=4,
                mood_label="Bình an",
                energy_level=4,
                local_day=_today_vn_str(),
                slot_label="morning",
            )
        )
        for _ in range(5):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="breath_box_2m",
                    activity_title="Thở hộp 2 phút",
                    outcome="completed",
                    fit_rating="helpful",
                )
            )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert decision["decision"] == "gentle_step_up"
    assert decision["recommend_expert"] is False
    assert "breathing" in decision["preferred_categories"]


def test_graceful_degradation_when_sources_missing_and_plan_endpoint_exposes_signal_decision():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, headers = _create_user("sig_missing")
    db = SessionLocal()
    try:
        # Zero rows across all 4 sources -> must NOT error
        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert decision["decision"] == "keep_current"
    assert isinstance(decision["signals_used"], list)

    # Also verify GET /api/v1/wellness/plan includes signal_decision
    plan_res = client.get("/api/v1/wellness/plan", headers=headers)
    assert plan_res.status_code == 200
    data = plan_res.json()["data"]
    assert "signal_decision" in data
    assert data["signal_decision"]["decision"] == "keep_current"
    assert data["signal_decision"]["non_diagnostic_notice_vi"]


def test_habit_learning_requires_minimum_two_completions_and_60_percent_rate():
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_habit_thresh")
    db = SessionLocal()
    try:
        # 1) grounding: only 1 completion (< 2) -> MUST NOT be preferred yet
        db.add(
            WellnessActivityFeedback(
                user_id=uid,
                local_day=_today_vn_str(),
                activity_id="grounding_54321",
                activity_title="Neo cảm giác",
                outcome="completed",
            )
        )
        # 2) reflection: 2 completed + 2 skipped (50% < 60%) -> MUST NOT be preferred
        for outcome in ("completed", "completed", "skipped", "skipped"):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="reflect_gratitude",
                    activity_title="Viết 1 điều biết ơn",
                    outcome=outcome,
                )
            )
        # 3) breathing: 2 completed + 1 skipped (66.7% >= 60%, count >= 2) -> MUST be preferred
        for outcome in ("completed", "completed", "skipped"):
            db.add(
                WellnessActivityFeedback(
                    user_id=uid,
                    local_day=_today_vn_str(),
                    activity_id="breath_446",
                    activity_title="Thở chậm 4-4-6",
                    outcome=outcome,
                )
            )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert "breathing" in decision["preferred_categories"]
    assert "grounding" not in decision["preferred_categories"]
    assert "reflection" not in decision["preferred_categories"]


def test_positive_daily_mood_score_in_unit_range_uses_label_scale_1_to_5():
    """Regression P0: DailyMood.score in [-1,+1] must NOT be compared against <= 2.2 (scale 1..5)."""
    from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

    uid, _headers = _create_user("sig_scale_fix")
    db = SessionLocal()
    try:
        today = date.today()
        # Real mood_service output for very positive sessions: score=+0.8, label=5
        for i in range(4):
            db.add(
                DailyMood(
                    user_id=uid,
                    day=today - timedelta(days=i),
                    score=0.8,
                    label=5,
                    session_count=2,
                    topics=["work"],
                )
            )
        db.commit()

        signals = aggregate_wellness_signals(db, uid)
        decision = decide_plan_adjustment(signals)
    finally:
        db.close()

    assert signals["daily_mood"]["avg_score"] == 5.0
    assert signals["daily_mood"]["consecutive_low_days"] == 0
    assert signals["daily_mood"]["status"] == "stable"
    assert decision["decision"] == "keep_current"
    assert decision["recommend_low_energy"] is False


def test_expert_client_detail_avg_mood_uses_daily_mood_label_scale_1_to_5():
    """Regression P0: GET /professionals/me/clients/{user_id} computes avg_mood_7d on 1..5 label scale."""
    from app.models.professional import Appointment, Professional
    from app.models.user import User

    client_uid, _client_headers = _create_user("client_scale")
    pro_uid, pro_headers = _create_user("pro_scale")

    db = SessionLocal()
    try:
        pro_user = db.query(User).filter(User.id == pro_uid).first()
        assert pro_user is not None
        pro_user.role = "professional"
        pro = Professional(
            user_id=pro_uid,
            title="ThS. Kiểm thử thang đo",
            bio="Chuyên gia kiểm thử",
            hourly_rate="500000",
            specializations_json='["căng thẳng"]',
            experience_years=5,
            is_verified=True,
        )
        db.add(pro)
        db.flush()

        apt = Appointment(
            user_id=client_uid,
            professional_id=pro.id,
            scheduled_time="2026-12-15 10:00",
            format="online",
            status="accepted",
            agreed_share=True,
        )
        db.add(apt)

        today = date.today()
        db.add(
            DailyMood(
                user_id=client_uid,
                day=today - timedelta(days=1),
                score=0.5,
                label=4,
                session_count=1,
                topics=[],
            )
        )
        db.add(
            DailyMood(
                user_id=client_uid,
                day=today,
                score=0.85,
                label=5,
                session_count=1,
                topics=[],
            )
        )
        db.commit()
    finally:
        db.close()

    res = client.get(f"/api/v1/professionals/me/clients/{client_uid}", headers=pro_headers)
    assert res.status_code == 200
    metrics = res.json()["data"]["wellness_metrics"]
    assert metrics["avg_mood_7d"] == 4.5
