"""Tests for PR 3: Mood Check-in Fixes & Realtime Multi-Source Composite Overview Charts."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.companion import ChatSession, DailyMood, SessionInsight
from app.models.models import (
    AIAnalysis,
    ConversationStressSignal,
    EmotionCheckin,
    IdentityVault,
    JournalEntry,
    ScreeningResult,
    User,
)


@pytest.fixture()
def pr3_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()

    user = User(
        id="pr3-user-1",
        email_blind_index=compute_blind_index("pr3@example.com"),
        hashed_password=get_password_hash("Pr3Pass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Người Dùng PR3"),
            email_encrypted=encrypt_field("pr3@example.com"),
        )
    )
    db.commit()

    token = create_access_token(user.id)
    client = TestClient(app)
    client.cookies.set("csrf_token", "pr3-csrf")
    client.headers.update(
        {
            "Authorization": f"Bearer {token}",
            "X-CSRF-Token": "pr3-csrf",
            "X-Timezone": "Asia/Ho_Chi_Minh",
        }
    )
    yield client, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_composite_adapts_when_only_ai_chat_exists(pr3_client):
    """Chỉ có dữ liệu Trò chuyện AI -> biểu đồ tổng hợp & biểu đồ tròn vẫn ước chừng realtime."""
    client, db, user = pr3_client

    chat_sess = ChatSession(user_id=user.id, title="Tâm sự tối", mode="counsel", status="closed")
    db.add(chat_sess)
    db.flush()
    db.add(
        SessionInsight(
            session_id=chat_sess.id,
            user_id=user.id,
            score=-0.35,
            label=2,
            topics=["work"],
            summary="Áp lực công việc cao",
        )
    )
    db.add(
        ConversationStressSignal(
            user_id=user.id,
            conversation_id=chat_sess.id,
            phase="after",
            score_1_5=4,
            confidence=0.88,
            label="high",
            model_version="v1",
            prompt_version="p1",
            input_hash="h_ai_only",
            is_crisis_flagged=False,
        )
    )
    db.commit()

    res = client.get("/api/v1/dashboard/overview?days=7&include_composite=true")
    assert res.status_code == 200
    data = res.json()["data"]

    # Legacy check-in trends stay null/empty (contract preserved)
    assert data["checkins_count"] == 0
    assert all(pt["stress"] is None for pt in data["mood_trends"])

    # Composite adapts & estimates from ai_chat!
    summary = data["composite_summary"]
    assert summary["sources_available"] == ["ai_chat"]
    assert summary["sources_count"] == 1
    assert summary["is_estimated"] is True
    assert summary["avg_mood"] is not None
    assert summary["avg_stress"] is not None

    today_pt = data["composite_trends"][-1]
    assert today_pt["mood"] is not None
    assert today_pt["stress"] is not None
    assert "ai_chat" in today_pt["sources_used"]

    pie = data["composite_emotion_distribution"]
    assert len(pie) > 0
    assert sum(item["percent"] for item in pie) == 100


def test_composite_exact_mode_with_all_5_sources_and_30d_window(pr3_client):
    """Đủ 5 nguồn (Check-in, AI Chat, Phân tích AI, Nhật ký, Test tâm lý) -> tính chính xác realtime."""
    client, db, user = pr3_client

    # 1. Check-in
    r_ck = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        json={"mood_score": 4, "mood_label": "Tốt", "energy_level": 4, "stress_level": 2},
    )
    assert r_ck.status_code == 201, r_ck.text

    # 2. AI Chat (DailyMood)
    db.add(
        DailyMood(
            user_id=user.id,
            day=datetime.now(timezone.utc).date(),
            score=0.5,
            label=4,
            session_count=1,
            topics=["sleep"],
        )
    )

    # 3. AI Emotion Analysis
    db.add(
        AIAnalysis(
            user_id=user.id,
            source_type="text_input",
            sentiment="positive",
            emotions_json=json.dumps([{"name": "Bình yên", "confidence": 0.9}]),
            topics_json=json.dumps(["công việc"]),
            stress_signals_json=json.dumps(["hơi mệt nhẹ"]),
            summary="Tâm trạng tích cực",
            supportive_response="Tiếp tục duy trì nhé",
            disclaimer="Không phải chẩn đoán y khoa",
            is_mock=False,
        )
    )

    # 4. Journal Entry
    db.add(
        JournalEntry(
            user_id=user.id,
            title="Một ngày nhẹ nhàng",
            content=encrypt_field("Hôm nay mọi thứ trôi chảy và dễ chịu."),
            mood_score=5,
            mood_tag="Vui vẻ",
            is_private=True,
        )
    )

    # 5. Psychological Screening
    db.add(
        ScreeningResult(
            user_id=user.id,
            questionnaire_code="PHQ-4",
            score=2,
            max_score=12,
            severity_level="minimal",
            interpretation="Mức độ nhẹ / ổn định",
            is_crisis_signal=False,
        )
    )
    db.commit()

    # Check 7d overview
    r7 = client.get("/api/v1/dashboard/overview?days=7")
    assert r7.status_code == 200
    d7 = r7.json()["data"]
    assert d7["days"] == 7
    assert len(d7["composite_trends"]) == 7
    summary = d7["composite_summary"]
    assert summary["sources_count"] == 5
    assert summary["is_estimated"] is False
    assert set(summary["sources_available"]) == {
        "checkin",
        "ai_chat",
        "ai_analysis",
        "journal",
        "screening",
    }
    assert summary["wellbeing_index"] is not None and summary["wellbeing_index"] >= 60
    assert sum(p["percent"] for p in d7["composite_emotion_distribution"]) == 100
    assert d7["streak_days"] >= 1

    # Check 30d overview
    r30 = client.get("/api/v1/dashboard/overview?days=30")
    assert r30.status_code == 200
    d30 = r30.json()["data"]
    assert d30["days"] == 30
    assert len(d30["composite_trends"]) == 30
    assert len(d30["mood_trends"]) == 30


def test_wellness_checkin_does_not_block_dashboard_checkin_limit(pr3_client):
    """Wellness adaptive check-in không khóa nhầm lượt check-in 2 lần/ngày trên Dashboard."""
    client, db, user = pr3_client

    # Insert a wellness_checkin row directly (same as AdaptiveWellnessService.checkin_and_propose_daily)
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    db.add(
        EmotionCheckin(
            user_id=user.id,
            mood_score=3,
            mood_label="Bình thường",
            energy_level=3,
            tz_name="Asia/Ho_Chi_Minh",
            local_day=now_naive.date().isoformat(),
            tz_source="recorded",
            slot_label="morning",
            tags_json=json.dumps(["wellness_checkin"]),
            created_at=now_naive,
        )
    )
    db.commit()

    # Dashboard /checkin/today must still allow user to perform their Dashboard check-in!
    r_td = client.get("/api/v1/dashboard/checkin/today")
    assert r_td.status_code == 200
    assert r_td.json()["data"]["can_checkin"] is True
    assert r_td.json()["data"]["used_today"] == 0

    r_post = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        json={"mood_score": 4, "mood_label": "Bình yên", "energy_level": 4, "stress_level": 2},
    )
    assert r_post.status_code == 201, r_post.text


def test_checkin_only_estimates_missing_stress_in_composite(pr3_client):
    """Chỉ có Check-in bỏ qua trường stress -> legacy stress=None, composite tự ước chừng stress."""
    client, _db, _user = pr3_client

    r_ck = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        json={"mood_score": 2, "mood_label": "Lo âu", "energy_level": 2},
    )
    assert r_ck.status_code == 201

    res = client.get("/api/v1/dashboard/overview?days=7&include_composite=true")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["mood_trends"][-1]["stress"] is None
    assert data["composite_trends"][-1]["stress"] is not None
    assert data["composite_trends"][-1]["stress"] >= 3.5
    assert data["composite_summary"]["is_estimated"] is True
