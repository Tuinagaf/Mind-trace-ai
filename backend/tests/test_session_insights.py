"""Tests for session_insights, daily_mood, analyze_session, compute_daily_mood, and GET /api/v1/chat/mood."""

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.core.topics import TOPIC_CODES
from app.main import app
from app.models.companion import ChatSession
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


def _create_and_send(headers: dict, content: str, mode: str = "counsel") -> str:
    r = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": mode})
    assert r.status_code == 201
    sid = r.json()["data"]["id"]
    rm = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        headers=headers,
        json={"content": content},
    )
    assert rm.status_code in (200, 201)
    return sid


def test_mood_endpoint_401_and_422_range_validation():
    today = datetime.now(timezone.utc).date()
    assert client.get(f"/api/v1/chat/mood?from={today}&to={today}").status_code == 401

    _, headers = _make_user("mood_val")
    # > 366 days -> 422
    far_future = today + timedelta(days=367)
    res_long = client.get(f"/api/v1/chat/mood?from={today}&to={far_future}", headers=headers)
    assert res_long.status_code == 422
    assert res_long.json()["success"] is False

    # from > to -> 422
    yesterday = today - timedelta(days=1)
    res_rev = client.get(f"/api/v1/chat/mood?from={today}&to={yesterday}", headers=headers)
    assert res_rev.status_code == 422
    assert res_rev.json()["success"] is False


def test_positive_negative_insights_topics_summary_and_idempotency():
    from app.models.companion import SessionInsight
    from app.services.session_analysis_service import analyze_session

    uid, headers = _make_user("ins_posneg")

    pos_raw = "Hôm nay tôi rất vui, hạnh phúc, bình yên và biết ơn vì giấc ngủ ngon và công việc suôn sẻ. VERBATIM_MARKER_POS_77"
    sid_pos = _create_and_send(headers, pos_raw)
    assert client.post(f"/api/v1/chat/sessions/{sid_pos}/close", headers=headers).status_code == 200

    neg_raw = "Tôi thấy rất buồn, căng thẳng, mệt mỏi, lo âu, áp lực học tập tài chính và cô đơn mất ngủ. VERBATIM_MARKER_NEG_88"
    sid_neg = _create_and_send(headers, neg_raw)
    assert client.post(f"/api/v1/chat/sessions/{sid_neg}/close", headers=headers).status_code == 200

    db = SessionLocal()
    try:
        ins_pos = db.query(SessionInsight).filter(SessionInsight.session_id == sid_pos).first()
        ins_neg = db.query(SessionInsight).filter(SessionInsight.session_id == sid_neg).first()
        assert ins_pos is not None
        assert ins_neg is not None

        assert ins_pos.score > 0
        assert ins_pos.label in (4, 5)
        assert ins_neg.score < 0
        assert ins_neg.label in (1, 2)

        # topics max 3, all in TOPIC_CODES; summary <= 300 chars and no verbatim message text
        for ins, marker in [(ins_pos, "VERBATIM_MARKER_POS_77"), (ins_neg, "VERBATIM_MARKER_NEG_88")]:
            assert isinstance(ins.topics, list)
            assert len(ins.topics) <= 3
            assert all(t in TOPIC_CODES for t in ins.topics)
            assert len(ins.summary) <= 300
            assert marker not in ins.summary

        # analyze_session is idempotent (calling twice creates no duplicate)
        first_id = ins_pos.id
        again = analyze_session(db, sid_pos)
        assert again is not None and again.id == first_id
        assert db.query(SessionInsight).filter(SessionInsight.session_id == sid_pos).count() == 1
    finally:
        db.close()


def test_daily_mood_aggregation_open_excluded_delete_recomputes_and_user_isolation():
    from app.models.companion import DailyMood, SessionInsight
    from app.services.mood_service import compute_daily_mood

    uid1, h1 = _make_user("dm_u1")
    uid2, h2 = _make_user("dm_u2")
    today = datetime.now(timezone.utc).date()
    yesterday = today - timedelta(days=1)

    # Create 2 closed sessions on today (one positive, one negative)
    sid1 = _create_and_send(h1, "Hôm nay tôi rất vui, hạnh phúc và bình yên về công việc.")
    assert client.post(f"/api/v1/chat/sessions/{sid1}/close", headers=h1).status_code == 200

    sid2 = _create_and_send(h1, "Tôi hơi buồn và lo lắng, mệt mỏi vì mất ngủ.")
    assert client.post(f"/api/v1/chat/sessions/{sid2}/close", headers=h1).status_code == 200

    # Create 1 OPEN session on today -> must NOT be counted
    _sid_open = _create_and_send(h1, "Phiên đang mở rất tuyệt vời và vui vẻ.", mode="screening")

    # Also create a closed session backdated to yesterday to ensure deleting today's session doesn't touch yesterday
    sid_yest = _create_and_send(h1, "Hôm qua tôi rất vui và thoải mái về gia đình.")
    assert client.post(f"/api/v1/chat/sessions/{sid_yest}/close", headers=h1).status_code == 200

    db = SessionLocal()
    try:
        # Backdate sid_yest to yesterday and recompute both days
        sess_y = db.query(ChatSession).filter(ChatSession.id == sid_yest).first()
        sess_y.closed_at = datetime(yesterday.year, yesterday.month, yesterday.day, 12, 0, tzinfo=timezone.utc)
        db.commit()
        compute_daily_mood(db, uid1, yesterday)
        dm1 = compute_daily_mood(db, uid1, today)
        dm2 = compute_daily_mood(db, uid1, today)
        db.commit()

        assert dm1 is not None and dm2 is not None
        assert dm1.session_count == 2
        assert dm1.score == dm2.score
        assert dm1.label == dm2.label

        ins1 = db.query(SessionInsight).filter(SessionInsight.session_id == sid1).first()
        ins2 = db.query(SessionInsight).filter(SessionInsight.session_id == sid2).first()
        expected_avg = round((ins1.score + ins2.score) / 2, 4)
        assert abs(dm1.score - expected_avg) < 1e-4
    finally:
        db.close()

    # GET /api/v1/chat/mood for u1 returns 2 days (yesterday and today); u2 sees empty list
    r_u1 = client.get(f"/api/v1/chat/mood?from={yesterday}&to={today}", headers=h1)
    assert r_u1.status_code == 200
    days_u1 = {item["day"]: item for item in r_u1.json()["data"]}
    assert set(days_u1.keys()) == {yesterday.isoformat(), today.isoformat()}
    assert days_u1[today.isoformat()]["session_count"] == 2

    r_u2 = client.get(f"/api/v1/chat/mood?from={yesterday}&to={today}", headers=h2)
    assert r_u2.status_code == 200
    assert r_u2.json()["data"] == []

    # Delete sid2 -> insight removed, today's daily_mood recomputed to sid1 only, yesterday untouched
    assert client.delete(f"/api/v1/chat/sessions/{sid2}", headers=h1).status_code in (200, 204)

    db = SessionLocal()
    try:
        assert db.query(SessionInsight).filter(SessionInsight.session_id == sid2).first() is None
        dm_today = db.query(DailyMood).filter(DailyMood.user_id == uid1, DailyMood.day == today).first()
        dm_yest = db.query(DailyMood).filter(DailyMood.user_id == uid1, DailyMood.day == yesterday).first()
        assert dm_today is not None and dm_today.session_count == 1
        assert dm_today.score > 0
        assert dm_yest is not None and dm_yest.session_count == 1
    finally:
        db.close()

    # Delete sid1 -> today has no closed insights -> today's daily_mood row deleted, yesterday still intact
    assert client.delete(f"/api/v1/chat/sessions/{sid1}", headers=h1).status_code in (200, 204)

    db = SessionLocal()
    try:
        assert db.query(DailyMood).filter(DailyMood.user_id == uid1, DailyMood.day == today).first() is None
        assert db.query(DailyMood).filter(DailyMood.user_id == uid1, DailyMood.day == yesterday).first() is not None
    finally:
        db.close()
