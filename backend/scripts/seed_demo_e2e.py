"""Idempotent End-to-End Demo Seed Script (Đợt 4 — Mục h).

Seeds a complete, verifiable thesis demo scenario:
  User -> DailyMood & 2/day Check-ins -> DASS-21 (21 items) & AI Insight -> Adaptive Wellness Plan
  -> Completed Appointment (agreed_share=True, 1-on-1 encrypted chat, shareable summary)
  -> Upcoming Accepted Appointment (6h from now -> triggers 24h reminder banner)
  -> Knowledge Articles (published + draft) -> Community Report resolved <24h -> Expert Verifications & Appeal
  -> Admin Quality KPIs immediately populated with real operational data.

Run:
  cd backend && PYTHONPATH=. .venv-mac/bin/python scripts/seed_demo_e2e.py
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
import json

from sqlalchemy.orm import Session

from app.core.database import Base, SessionLocal, engine
from app.core.encryption import encrypt_field
from app.core.security import get_password_hash
from app.models.admin_role import AdminAuditLog
from app.models.community import CommunityPost, CommunityReport
from app.models.companion import ChatSession, DailyMood, SessionInsight
from app.models.knowledge import KnowledgeArticle
from app.models.models import ScreeningResult
from app.models.privacy import ConsentSetting
from app.models.professional import (
    Appointment,
    ExpertAppointmentMessage,
    ExpertAppointmentNote,
    Professional,
    ProfessionalVerification,
)
from app.models.user import User
from app.models.wellness import EmotionCheckin, WellnessActivityFeedback
from app.repositories.consent_repository import ConsentRepository
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role
from app.services.wellness_service import AdaptiveWellnessService

DEMO_USER_EMAIL = "demo.user@mindtrace.app"
DEMO_EXPERT_EMAIL = "demo.expert@mindtrace.app"
DEMO_REJECTED_EXPERT_EMAIL = "demo.expert.rejected@mindtrace.app"
DEMO_ADMIN_EMAIL = "demo.admin@mindtrace.app"
DEMO_PASSWORD = "DemoPass123!"


def _get_or_create_user(db: Session, *, email: str, full_name: str, role: str = "USER") -> User:
    existing = UserRepository.find_by_email(db, email)
    if existing is not None:
        return existing
    user = UserRepository.create_user(
        db=db,
        email=email,
        hashed_password=get_password_hash(DEMO_PASSWORD),
        full_name=full_name,
        role=role,
        is_verified=True,
    )
    ConsentRepository.upsert_consent(db, user.id, "service", True)
    ConsentRepository.upsert_consent(db, user.id, "analytics", True)
    ConsentRepository.upsert_consent(db, user.id, "ai_sharing", True)
    db.flush()
    return user


def _ensure_consent_setting(db: Session, user_id: str, key: str, granted: bool = True) -> None:
    row = (
        db.query(ConsentSetting)
        .filter(ConsentSetting.user_id == user_id, ConsentSetting.key == key)
        .first()
    )
    if row is None:
        db.add(ConsentSetting(user_id=user_id, key=key, granted=granted, version="2026-11-29"))
    else:
        row.granted = granted


def seed_demo_e2e(db: Session) -> dict:
    """Idempotently seed the complete Mind Trace AI end-to-end demo scenario."""
    now = datetime.now(timezone.utc)
    today = date.today()
    today_vn = (now + timedelta(hours=7)).strftime("%Y-%m-%d")

    # 1. Users: Demo User, Verified Expert, Rejected Expert (for approval/rejection KPI), Ops Admin
    demo_user = _get_or_create_user(db, email=DEMO_USER_EMAIL, full_name="Nguyễn Minh An", role="USER")
    demo_expert_user = _get_or_create_user(
        db, email=DEMO_EXPERT_EMAIL, full_name="ThS. Lê Thanh Hà", role="professional"
    )
    demo_rejected_user = _get_or_create_user(
        db, email=DEMO_REJECTED_EXPERT_EMAIL, full_name="Hồ sơ thử nghiệm", role="USER"
    )
    demo_admin = _get_or_create_user(db, email=DEMO_ADMIN_EMAIL, full_name="Quản trị Mind Trace", role="ADMIN")

    for role_name in ("ops_admin", "expert_reviewer", "moderator", "content_editor"):
        grant_role(db, actor=None, user_id=demo_admin.id, role=role_name)

    _ensure_consent_setting(db, demo_user.id, "personal_mood_view", True)
    _ensure_consent_setting(db, demo_user.id, "ai_deep_questions", True)
    _ensure_consent_setting(db, demo_user.id, "anonymous_analytics", True)

    # 2. DailyMood (5-day declining trend) + Today's 2 EmotionCheckins
    mood_scores = [4.0, 3.6, 3.1, 2.5, 2.1]
    for idx, sc in enumerate(mood_scores):
        d = today - timedelta(days=len(mood_scores) - 1 - idx)
        if db.query(DailyMood).filter(DailyMood.user_id == demo_user.id, DailyMood.day == d).first() is None:
            db.add(
                DailyMood(
                    user_id=demo_user.id,
                    day=d,
                    score=sc,
                    label=max(1, int(round(sc))),
                    session_count=1,
                    topics=["Căng thẳng", "Giấc ngủ"],
                )
            )

    if db.query(EmotionCheckin).filter(EmotionCheckin.user_id == demo_user.id).count() == 0:
        db.add(
            EmotionCheckin(
                user_id=demo_user.id,
                mood_score=2,
                mood_label="Hơi căng thẳng",
                energy_level=2,
                stress_level=4,
                local_day=today_vn,
                slot_label="morning",
            )
        )
        db.add(
            EmotionCheckin(
                user_id=demo_user.id,
                mood_score=3,
                mood_label="Đỡ hơn sau nghỉ trưa",
                energy_level=3,
                stress_level=3,
                local_day=today_vn,
                slot_label="evening",
            )
        )

    # 3. ScreeningResult (DASS-21) + AI SessionInsight
    if db.query(ScreeningResult).filter(ScreeningResult.user_id == demo_user.id).count() == 0:
        db.add(
            ScreeningResult(
                user_id=demo_user.id,
                questionnaire_code="DASS-21",
                score=56,
                max_score=126,
                severity_level="moderate",
                interpretation="DASS-21: Trầm cảm 16/42 (Trung bình), Lo âu 14/42 (Trung bình), Căng thẳng 26/42 (Nặng).",
                recommendations_json=json.dumps(
                    ["Ưu tiên nghỉ ngơi và cân nhắc đặt lịch tham vấn cùng chuyên gia tâm lý."],
                    ensure_ascii=False,
                ),
                is_crisis_signal=False,
            )
        )

    if db.query(SessionInsight).filter(SessionInsight.user_id == demo_user.id).count() == 0:
        chat_sess = ChatSession(
            user_id=demo_user.id,
            title="Chia sẻ về áp lực đồ án và giấc ngủ",
            mode="vent",
            status="closed",
        )
        db.add(chat_sess)
        db.flush()
        db.add(
            SessionInsight(
                session_id=chat_sess.id,
                user_id=demo_user.id,
                score=2.2,
                label=2,
                topics=["Căng thẳng", "Giấc ngủ"],
                summary="Người dùng chia sẻ áp lực tiến độ và khó ngủ trong 1 tuần qua, muốn tìm kỹ thuật thư giãn ngắn.",
            )
        )

    # 4. Adaptive Wellness Plan + Feedback (learns breathing preferred)
    AdaptiveWellnessService.get_or_bootstrap_plan(db, demo_user.id)
    if db.query(WellnessActivityFeedback).filter(WellnessActivityFeedback.user_id == demo_user.id).count() == 0:
        for _ in range(3):
            db.add(
                WellnessActivityFeedback(
                    user_id=demo_user.id,
                    local_day=today_vn,
                    activity_id="breath_446",
                    activity_title="Thở chậm 4-4-6 để dịu nhịp tim",
                    outcome="completed",
                    fit_rating="helpful",
                )
            )
        for _ in range(2):
            db.add(
                WellnessActivityFeedback(
                    user_id=demo_user.id,
                    local_day=today_vn,
                    activity_id="walk_mindful_10m",
                    activity_title="Đi bộ chánh niệm 10 phút",
                    outcome="skipped",
                    fit_rating="too_hard",
                )
            )

    # 5. Verified Expert + Rejected Expert + Appeal resolved (for Admin Quality KPIs)
    pro = db.query(Professional).filter(Professional.user_id == demo_expert_user.id).first()
    if pro is None:
        pro = Professional(
            user_id=demo_expert_user.id,
            title="ThS. Tâm lý lâm sàng Lê Thanh Hà",
            bio="6 năm kinh nghiệm tham vấn CBT, quản trị căng thẳng và vệ sinh giấc ngủ.",
            hourly_rate="500.000 VNĐ",
            specializations_json='["Căng thẳng", "Lo âu", "Giấc ngủ"]',
            experience_years=6,
            is_verified=True,
            is_demonstration_data=True,
        )
        db.add(pro)
        db.flush()

    if db.query(ProfessionalVerification).filter(ProfessionalVerification.professional_id == pro.id).first() is None:
        db.add(
            ProfessionalVerification(
                professional_id=pro.id,
                license_number="PSY-VN-2026-001",
                issuing_authority="Hội Tâm lý học Việt Nam",
                verification_status="approved",
                submitted_at=now - timedelta(days=10),
                reviewed_by=demo_admin.id,
                reviewed_at=now - timedelta(days=9),
                suspended_at=now - timedelta(days=9, hours=4),
                appeal_status="overturned",
            )
        )

    rej_pro = db.query(Professional).filter(Professional.user_id == demo_rejected_user.id).first()
    if rej_pro is None:
        rej_pro = Professional(
            user_id=demo_rejected_user.id,
            title="Hồ sơ chưa đủ minh chứng",
            bio="Hồ sơ mẫu dùng kiểm thử tỷ lệ từ chối.",
            hourly_rate="300.000 VNĐ",
            specializations_json='["Tổng quát"]',
            experience_years=1,
            is_verified=False,
            is_demonstration_data=True,
        )
        db.add(rej_pro)
        db.flush()

    if db.query(ProfessionalVerification).filter(ProfessionalVerification.professional_id == rej_pro.id).first() is None:
        db.add(
            ProfessionalVerification(
                professional_id=rej_pro.id,
                license_number="PSY-VN-2026-002",
                issuing_authority="Đơn vị thử nghiệm",
                verification_status="rejected",
                review_reason="Thiếu bản scan chứng chỉ hành nghề hợp lệ.",
                submitted_at=now - timedelta(days=5),
                reviewed_by=demo_admin.id,
                reviewed_at=now - timedelta(days=4),
            )
        )

    # 6. Completed Appointment (with encrypted chat + shareable summary) & Upcoming Appointment (6h -> reminder)
    existing_apts = db.query(Appointment).filter(Appointment.user_id == demo_user.id).all()
    if not existing_apts:
        completed_apt = Appointment(
            user_id=demo_user.id,
            professional_id=pro.id,
            scheduled_at=now - timedelta(days=2),
            scheduled_time=(now - timedelta(days=2)).strftime("%d/%m/%Y %H:%M"),
            format="online",
            status="completed",
            notes="Kết quả DASS-21 mức căng thẳng cao, cần hỗ trợ giấc ngủ",
            price_total="500.000 VNĐ",
            location_text="https://meet.example.com/mindtrace-demo-past",
            agreed_share=True,
            confirmed_at=now - timedelta(days=3),
        )
        db.add(completed_apt)
        db.flush()

        db.add(
            ExpertAppointmentMessage(
                appointment_id=completed_apt.id,
                sender_role="user",
                content=encrypt_field("Chào chuyên gia, em đã đồng ý chia sẻ tóm tắt DASS-21 ạ."),
            )
        )
        db.add(
            ExpertAppointmentMessage(
                appointment_id=completed_apt.id,
                sender_role="professional",
                content=encrypt_field("Chào em, mình đã xem tóm tắt và chuẩn bị bài tập thở 4-7-8 cho buổi gặp."),
            )
        )
        db.add(
            ExpertAppointmentNote(
                appointment_id=completed_apt.id,
                professional_id=pro.id,
                summary_shareable="Buổi tư vấn tập trung nhận diện nguồn căng thẳng học tập và thực hành thở chậm 4-4-6 trước khi ngủ.",
                private_notes=encrypt_field("Ghi chú lâm sàng nội bộ — chỉ chuyên gia thấy."),
                follow_up_plan="Duy trì nhật ký cảm xúc 7 ngày và theo dõi giấc ngủ ở buổi hẹn tiếp theo.",
            )
        )

        upcoming_dt = now + timedelta(hours=6)
        db.add(
            Appointment(
                user_id=demo_user.id,
                professional_id=pro.id,
                scheduled_at=upcoming_dt,
                scheduled_time=upcoming_dt.strftime("%d/%m/%Y %H:%M"),
                format="online",
                status="accepted",
                notes="Buổi theo dõi tiến độ giấc ngủ và lộ trình Wellness",
                price_total="500.000 VNĐ",
                location_text="https://meet.example.com/mindtrace-demo-upcoming",
                agreed_share=True,
                confirmed_at=now - timedelta(hours=12),
            )
        )

    # 7. Knowledge Articles (1 published + 1 draft for Admin Knowledge tab)
    if db.query(KnowledgeArticle).filter(KnowledgeArticle.slug == "ky-thuat-hit-tho-4-7-8").first() is None:
        db.add(
            KnowledgeArticle(
                slug="ky-thuat-hit-tho-4-7-8",
                title="Kỹ thuật hít thở 4-7-8 giúp làm dịu hệ thần kinh",
                body=(
                    "Hít thở chậm theo nhịp 4-7-8 giúp kích hoạt hệ thần kinh phó giao cảm, giảm nhịp tim và xoa dịu căng thẳng.\n\n"
                    "Thực hành: Hít vào qua mũi 4 giây, giữ nhẹ 7 giây và thở ra từ từ qua miệng 8 giây trong 4 chu kỳ."
                ),
                status="published",
                reviewed_by=demo_admin.id,
                published_at=now - timedelta(days=1),
            )
        )
    if db.query(KnowledgeArticle).filter(KnowledgeArticle.slug == "ve-sinh-giac-ngu-co-ban").first() is None:
        db.add(
            KnowledgeArticle(
                slug="ve-sinh-giac-ngu-co-ban",
                title="Vệ sinh giấc ngủ cơ bản cho người hay thức khuya",
                body=(
                    "Giữ giờ thức dậy cố định và giảm ánh sáng xanh 45 phút trước khi ngủ giúp đồng hồ sinh học ổn định hơn."
                ),
                status="draft",
            )
        )

    # 8. Community Post + Resolved Report within 24h (for Admin SLA KPI)
    if db.query(CommunityReport).count() == 0:
        post = CommunityPost(
            author_id=demo_user.id,
            anonymous_label="Thành viên ẩn danh",
            is_anonymous=True,
            title="Chia sẻ cách mình vượt qua tuần áp lực đồ án",
            content="Mình bắt đầu chia nhỏ việc và thở chậm 3 phút mỗi khi thấy ngợp.",
            topic_code="stress",
        )
        db.add(post)
        db.flush()
        db.add(
            CommunityReport(
                post_id=post.id,
                reporter_id=demo_expert_user.id,
                reason="spam",
                details="Báo cáo kiểm thử quy trình kiểm duyệt trong 24h.",
                status="dismissed",
                created_at=now - timedelta(hours=3),
            )
        )
        db.add(
            AdminAuditLog(
                actor_user_id=demo_admin.id,
                action="report_resolve",
                target_user_id=None,
                role="moderator",
                detail={"source": "seed_demo", "decision": "dismiss"},
                created_at=now - timedelta(hours=1),
            )
        )

    # 9. Seed Expert weekly open & blocked slots (for Google Calendar & Availability UI)
    from app.models.professional import ExpertSlot
    from app.models.system import Notification
    from app.services.notification_service import create_notification_from_template

    if db.query(ExpertSlot).filter(ExpertSlot.professional_id == pro.id).count() == 0:
        base_day = (now + timedelta(hours=7)).date()
        for day_delta in range(1, 8):
            d = base_day + timedelta(days=day_delta)
            for h in (9, 10, 14, 15):
                utc_start = datetime(d.year, d.month, d.day, h, 0, 0, tzinfo=timezone.utc) - timedelta(hours=7)
                db.add(
                    ExpertSlot(
                        professional_id=pro.id,
                        starts_at=utc_start,
                        duration_minutes=30,
                        status="blocked" if (day_delta == 2 and h == 15) else "open",
                    )
                )

    # 10. Seed unread notifications for User, Expert, and Admin so NotificationBell works across all 3 spaces
    if db.query(Notification).filter(Notification.user_id == demo_user.id).count() == 0:
        create_notification_from_template(db, user_id=demo_user.id, template_key="appointment_accepted")
        create_notification_from_template(db, user_id=demo_user.id, template_key="appointment_reminder_24h")
    if db.query(Notification).filter(Notification.user_id == demo_expert_user.id).count() == 0:
        create_notification_from_template(db, user_id=demo_expert_user.id, template_key="appointment_requested")
        create_notification_from_template(db, user_id=demo_expert_user.id, template_key="consultation_message_received")
    if db.query(Notification).filter(Notification.user_id == demo_admin.id).count() == 0:
        create_notification_from_template(db, user_id=demo_admin.id, template_key="expert_application_submitted")
        create_notification_from_template(db, user_id=demo_admin.id, template_key="community_report_created")

    # 11. Seed 7-day ActivityEvent traffic for Admin DAU/WAU/MAU chart
    from app.models.admin_role import ActivityEvent
    import hashlib

    if db.query(ActivityEvent).count() == 0:
        for idx, uid in enumerate((demo_user.id, demo_expert_user.id, demo_admin.id)):
            uid_hash = hashlib.sha256(f"demo-act-{uid}".encode("utf-8")).hexdigest()[:64]
            for d_off in range(7):
                day_obj = (now + timedelta(hours=7)).date() - timedelta(days=d_off)
                if (d_off + idx) % 2 == 0 or d_off == 0:
                    db.add(
                        ActivityEvent(
                            user_id_hash=uid_hash,
                            kind="app_open",
                            day=day_obj,
                        )
                    )

    db.commit()
    return {
        "user_id": demo_user.id,
        "expert_user_id": demo_expert_user.id,
        "admin_user_id": demo_admin.id,
        "professional_id": pro.id,
    }


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        info = seed_demo_e2e(db)
        print("Seeded Mind Trace AI E2E demo scenario successfully:")
        print(f"  User  : {DEMO_USER_EMAIL} / {DEMO_PASSWORD} (id={info['user_id']})")
        print(f"  Expert: {DEMO_EXPERT_EMAIL} / {DEMO_PASSWORD} (id={info['expert_user_id']})")
        print(f"  Admin : {DEMO_ADMIN_EMAIL} / {DEMO_PASSWORD} (id={info['admin_user_id']})")
    finally:
        db.close()


if __name__ == "__main__":
    main()
