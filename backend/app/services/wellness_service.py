"""Adaptive Wellness Plan Engine (SQLAlchemy 2.0 + Safety Engine + Optional Gemini Personalization).

Core guarantees:
1. Non-diagnostic: DASS-21 and check-ins NEVER diagnose or prescribe clinical protocols.
2. Explicit confirmation: Proposals are stored as `pending` adjustments; active plans are
   NEVER overwritten until the user explicitly chooses Apply / Swap / Keep Current.
3. Immutable history: Every accepted change saves a version snapshot in `wellness_plan_versions`.
4. Strict user isolation: Every query filters by `user_id == current_user.id`.
5. Independent Safety Engine: Runs on every check-in/reflection regardless of Gemini.
6. Curated library only: Gemini can only explain/reorder/adjust duration within `ACTIVITY_LIBRARY`.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence
from zoneinfo import ZoneInfo

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.redaction import redact as redact_pii
from app.models.base import generate_uuid
from app.models.clinical import ScreeningResult
from app.models.privacy import UserConsent
from app.models.wellness import (
    EmotionCheckin,
    WellnessActivityFeedback,
    WellnessDailyPlan,
    WellnessPlan,
    WellnessPlanAdjustment,
    WellnessPlanVersion,
)
from app.services.wellness_library import (
    ACTIVITY_BY_ID,
    annotate_library_with_time_of_day,
    get_activity_dict,
    get_time_of_day_context,
    list_library_dicts,
    recommend_for_time_of_day,
    select_activities_for_state,
)
from app.services.wellness_safety import (
    NON_DIAGNOSTIC_DISCLAIMER_VI,
    WellnessSafetyEngine,
)
from app.services.wellness_signals import (
    aggregate_wellness_signals,
    decide_plan_adjustment,
)
from app.services.wellness_roadmap_service import (
    build_multi_horizon_roadmap,
    evaluate_roadmap_readiness,
)

logger = logging.getLogger(__name__)

try:
    VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    VN_TZ = timezone(timedelta(hours=7))


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _today_vn() -> str:
    return _utc_now().astimezone(VN_TZ).strftime("%Y-%m-%d")


FOCUS_AREA_GOALS: Dict[str, Dict[str, str]] = {
    "calm_mind": {
        "weekly": "Dành 3–5 phút mỗi ngày cho một nhịp thở chậm hoặc neo cảm giác khi tâm trí căng.",
        "monthly": "Xây thói quen nhận diện sớm tín hiệu căng thẳng và cho phép mình hạ nhịp kịp thời.",
    },
    "sleep_rest": {
        "weekly": "Tạo khoảng đệm 10 phút giảm màn hình vào ít nhất 3 buổi tối trong tuần.",
        "monthly": "Hình thành nhịp nghỉ ngơi êm dịu và ổn định hơn vào buổi tối.",
    },
    "daily_rhythm": {
        "weekly": "Chọn 1 bước nhỏ vừa sức mỗi ngày thay vì ép mình hoàn thành mọi thứ cùng lúc.",
        "monthly": "Duy trì nhịp sinh hoạt linh hoạt theo năng lượng thực tế của cơ thể.",
    },
    "emotional_clarity": {
        "weekly": "Ghi lại ngắn gọn cảm xúc thật của mình 2–3 lần trong tuần mà không phán xét.",
        "monthly": "Hiểu rõ hơn điều gì giúp mình dễ chịu và điều gì thường làm mình quá tải.",
    },
    "social_connection": {
        "weekly": "Giữ 1 kết nối nhỏ, an toàn với người bạn tin cậy hoặc đặt 1 ranh giới bảo vệ năng lượng.",
        "monthly": "Cân bằng giữa không gian riêng tư và sự nâng đỡ từ những người đáng tin cậy.",
    },
}


class AdaptiveWellnessService:
    """Core service for Baseline, Dynamic Daily Plan, Weekly/Monthly Reviews & Versioning."""

    @staticmethod
    def _get_consents(db: Session, user_id: str) -> Dict[str, bool]:
        rows = db.execute(select(UserConsent).where(UserConsent.user_id == user_id)).scalars().all()
        by_type = {r.consent_type: bool(r.accepted) for r in rows}
        return {
            "service": by_type.get("service", True),
            "analytics": by_type.get("analytics", True),
            "ai_sharing": by_type.get("ai_sharing", False),
        }

    @staticmethod
    def _get_latest_dass(db: Session, user_id: str) -> Optional[ScreeningResult]:
        return db.execute(
            select(ScreeningResult)
            .where(ScreeningResult.user_id == user_id)
            .order_by(desc(ScreeningResult.created_at))
            .limit(1)
        ).scalar_one_or_none()

    @staticmethod
    def _get_recent_checkins(db: Session, user_id: str, days: int = 14) -> List[EmotionCheckin]:
        cutoff = _utc_now() - timedelta(days=days)
        return list(
            db.execute(
                select(EmotionCheckin)
                .where(
                    EmotionCheckin.user_id == user_id,
                    EmotionCheckin.created_at >= cutoff,
                )
                .order_by(desc(EmotionCheckin.created_at))
                .limit(30)
            )
            .scalars()
            .all()
        )

    @staticmethod
    def _save_version_snapshot(
        db: Session,
        plan: WellnessPlan,
        *,
        change_source: str,
        summary_vi: str,
        daily_plan: Optional[WellnessDailyPlan] = None,
    ) -> WellnessPlanVersion:
        snapshot = {
            "plan_status": plan.status,
            "needs_profile": copy.deepcopy(plan.needs_profile_json or {}),
            "baseline_plan": copy.deepcopy(plan.baseline_plan_json or {}),
            "weekly_goals": copy.deepcopy(plan.weekly_goals_json or []),
            "monthly_goals": copy.deepcopy(plan.monthly_goals_json or []),
        }
        if daily_plan is not None:
            snapshot["daily_plan"] = {
                "local_day": daily_plan.local_day,
                "status": daily_plan.status,
                "energy_level": daily_plan.energy_level,
                "available_minutes": daily_plan.available_minutes,
                "activities": copy.deepcopy(daily_plan.activities_json or []),
            }

        ver = WellnessPlanVersion(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=plan.user_id,
            version_number=plan.current_version,
            change_source=change_source,
            summary_vi=summary_vi,
            snapshot_json=snapshot,
            created_at=_utc_now(),
        )
        db.add(ver)
        return ver

    @staticmethod
    def _build_baseline_goals(focus_areas: Sequence[str], preferred_pace: str) -> tuple[List[Dict], List[Dict]]:
        areas = [a for a in focus_areas if a in FOCUS_AREA_GOALS] or ["calm_mind", "daily_rhythm"]
        weekly: List[Dict] = []
        monthly: List[Dict] = []
        for idx, area in enumerate(areas[:3], start=1):
            weekly.append(
                {
                    "id": f"wk_{area}_{idx}",
                    "focus_area": area,
                    "title": FOCUS_AREA_GOALS[area]["weekly"],
                    "pace": preferred_pace,
                    "review_note": "Mục tiêu nền có thể điều chỉnh bất cứ khi nào bạn cần.",
                }
            )
            monthly.append(
                {
                    "id": f"mo_{area}_{idx}",
                    "focus_area": area,
                    "title": FOCUS_AREA_GOALS[area]["monthly"],
                    "review_note": "Xem xét lại sau mỗi tuần/tháng — không cố định cứng 30 ngày.",
                }
            )
        return weekly, monthly

    @staticmethod
    def get_or_bootstrap_plan(db: Session, user_id: str) -> WellnessPlan:
        plan = db.execute(select(WellnessPlan).where(WellnessPlan.user_id == user_id)).scalar_one_or_none()
        if plan is not None:
            return plan

        now = _utc_now()
        focus_areas = ["calm_mind", "daily_rhythm"]
        weekly_goals, monthly_goals = AdaptiveWellnessService._build_baseline_goals(focus_areas, "gentle")
        plan = WellnessPlan(
            id=generate_uuid(),
            user_id=user_id,
            status="active",
            current_version=1,
            needs_profile_json={
                "focus_areas": focus_areas,
                "daily_time_minutes": 10,
                "preferred_pace": "gentle",
                "personal_note": "",
            },
            baseline_plan_json={
                "summary_vi": "Lộ trình tự chăm sóc linh hoạt giúp bạn lắng nghe nhịp năng lượng mỗi ngày.",
                "non_diagnostic_note": NON_DIAGNOSTIC_DISCLAIMER_VI,
            },
            weekly_goals_json=weekly_goals,
            monthly_goals_json=monthly_goals,
            created_at=now,
            updated_at=now,
        )
        db.add(plan)
        db.flush()
        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source="initial_baseline",
            summary_vi="Khởi tạo mục tiêu nền ban đầu.",
        )
        db.commit()
        db.refresh(plan)
        return plan

    @staticmethod
    def get_or_create_today_daily_plan(db: Session, plan: WellnessPlan) -> WellnessDailyPlan:
        today = _today_vn()
        daily = db.execute(
            select(WellnessDailyPlan).where(
                WellnessDailyPlan.user_id == plan.user_id,
                WellnessDailyPlan.local_day == today,
            )
        ).scalar_one_or_none()
        if daily is not None:
            return daily

        needs = (plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"]
        avail = int((plan.needs_profile_json or {}).get("daily_time_minutes") or 10)
        activities = select_activities_for_state(
            energy_level=3,
            available_minutes=avail,
            needs=needs,
            max_items=2,
            db=db,
        )
        now = _utc_now()
        daily = WellnessDailyPlan(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=plan.user_id,
            local_day=today,
            status="paused" if plan.status == "paused" else "active",
            energy_level=3,
            available_minutes=avail,
            activities_json=activities,
            created_at=now,
            updated_at=now,
        )
        db.add(daily)
        db.commit()
        db.refresh(daily)
        return daily

    @staticmethod
    def create_or_update_baseline(
        db: Session,
        user_id: str,
        *,
        focus_areas: Sequence[str],
        daily_time_minutes: int = 10,
        preferred_pace: str = "gentle",
        personal_note: Optional[str] = None,
    ) -> Dict[str, Any]:
        # Run Safety Engine on personal_note first
        latest_dass = AdaptiveWellnessService._get_latest_dass(db, user_id)
        recent_checkins = AdaptiveWellnessService._get_recent_checkins(db, user_id)
        safety = WellnessSafetyEngine.evaluate(
            texts=[personal_note],
            recent_mood_scores=[c.mood_score for c in recent_checkins],
            recent_energy_levels=[c.energy_level for c in recent_checkins],
            latest_dass_severity=latest_dass.severity_level if latest_dass else None,
        )

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        # Snapshot previous version BEFORE updating
        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source="baseline_update",
            summary_vi=f"Lưu phiên bản v{plan.current_version} trước khi cập nhật mục tiêu nền.",
        )

        weekly_goals, monthly_goals = AdaptiveWellnessService._build_baseline_goals(focus_areas, preferred_pace)
        now = _utc_now()
        plan.current_version += 1
        plan.needs_profile_json = {
            "focus_areas": list(focus_areas) or ["calm_mind", "daily_rhythm"],
            "daily_time_minutes": max(3, min(60, int(daily_time_minutes))),
            "preferred_pace": preferred_pace,
            "personal_note": (personal_note or "").strip()[:500],
        }
        plan.baseline_plan_json = {
            "summary_vi": "Mục tiêu nền được xây dựng từ nhu cầu bạn chia sẻ và sẽ luôn được xem xét lại theo tuần/tháng.",
            "dass_context_note": (
                "Có ghi nhận kết quả DASS-21 gần nhất chỉ để tham khảo bối cảnh tự chăm sóc, không phải chẩn đoán hay phác đồ điều trị."
                if latest_dass
                else "Chưa có bài DASS-21 gần đây — bạn có thể làm bất cứ lúc nào nếu muốn."
            ),
            "non_diagnostic_note": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }
        plan.weekly_goals_json = weekly_goals
        plan.monthly_goals_json = monthly_goals
        plan.updated_at = now
        db.commit()
        db.refresh(plan)

        overview = AdaptiveWellnessService.get_full_overview(db, user_id)
        overview["safety"] = safety.to_dict()
        return overview

    @staticmethod
    async def _optional_gemini_explanation(
        *,
        mood_label: str,
        energy_level: int,
        available_minutes: int,
        activities: List[Dict[str, Any]],
        ai_sharing_allowed: bool,
    ) -> tuple[str, str, bool]:
        """Ask Gemini ONLY to explain why vetted activities fit and offer 1 gentle reflection question.

        Never allows Gemini to invent exercises, diagnose, or mutate plans.
        Falls back cleanly to deterministic Vietnamese text if consent is OFF or Gemini fails.
        """
        act_titles = ", ".join(a["title"] for a in activities)
        time_ctx = get_time_of_day_context()
        default_reason = (
            f"Vào {time_ctx['label_vi'].lower()} ({time_ctx['window_vi']}), dựa trên trạng thái '{mood_label}', "
            f"mức năng lượng {energy_level}/5 và quỹ thời gian {available_minutes} phút, "
            f"hệ thống gợi ý {len(activities)} hoạt động nhẹ nhàng phù hợp khung giờ này ({act_titles})."
        )
        default_reflection = "Điều nhỏ nào có thể giúp bạn thấy dễ thở hơn một chút trong khung giờ này?"

        if not ai_sharing_allowed:
            return default_reason, default_reflection, False

        try:
            from app.services.ai_provider import GeminiProvider, get_ai_provider

            provider = get_ai_provider()
            if not isinstance(provider, GeminiProvider):
                return default_reason, default_reflection, False

            safe_mood = redact_pii(mood_label)
            prompt = (
                "Bạn là Trợ lý Tự chăm sóc của Mind Trace AI. "
                "TUYỆT ĐỐI KHÔNG chẩn đoán bệnh, KHÔNG đưa phác đồ điều trị, KHÔNG sáng tạo bài tập mới, "
                "KHÔNG dùng lời lẽ trách móc hay ép buộc.\n"
                f"Thời điểm hiện tại: {time_ctx['label_vi']} ({time_ctx['window_vi']}).\n"
                f"Trạng thái tự báo cáo: cảm xúc '{safe_mood}', năng lượng {energy_level}/5, thời gian {available_minutes} phút.\n"
                f"Danh sách hoạt động đã được kiểm duyệt: {act_titles}.\n"
                "Hãy trả về JSON hợp lệ với đúng 2 trường:\n"
                '{"reason_vi": "1-2 câu giải thích nhẹ nhàng vì sao gợi ý này phù hợp với cảm xúc và thời điểm trong ngày", '
                '"reflection_prompt_vi": "1 câu hỏi phản tư ngắn gọn, dịu dàng"}'
            )
            raw = await asyncio.to_thread(
                provider.generate,
                "Bạn là Trợ lý Tự chăm sóc Mind Trace AI. Luôn trả về đúng 1 JSON object hợp lệ.",
                "",
                prompt,
                skip_crisis_check=True,
            )
            raw = (raw or "").strip()
            if raw.startswith("```"):
                raw = raw.strip("`").replace("json", "", 1).strip()
            m_json = re.search(r"\{[\s\S]*\}", raw)
            parsed = json.loads(m_json.group(0) if m_json else raw)
            reason = str(parsed.get("reason_vi") or "").strip() or default_reason
            refl = str(parsed.get("reflection_prompt_vi") or "").strip() or default_reflection
            return reason, refl, True
        except Exception as exc:
            logger.info("Wellness Gemini personalization fallback (non-fatal): %s", type(exc).__name__)
            return default_reason, default_reflection, False

    @staticmethod
    async def checkin_and_propose_daily(
        db: Session,
        user_id: str,
        *,
        mood_score: int,
        mood_label: str,
        energy_level: int,
        available_minutes: int,
        note: Optional[str] = None,
        wants_adjustment: bool = True,
    ) -> Dict[str, Any]:
        """Record self-reported check-in, run Safety Engine, and create a PENDING proposal if requested.

        NEVER mutates the active daily plan until user explicitly confirms via `resolve_adjustment`.
        """
        now = _utc_now()
        today = _today_vn()

        # 1. Record check-in (preserving existing emotion_checkins table for Dashboard compatibility)
        vn_hour = now.astimezone(VN_TZ).hour
        slot_lbl = "morning" if vn_hour < 12 else ("evening" if vn_hour >= 17 else "other")
        checkin = EmotionCheckin(
            id=generate_uuid(),
            user_id=user_id,
            mood_score=max(1, min(5, int(mood_score))),
            mood_label=mood_label.strip(),
            energy_level=max(1, min(5, int(energy_level))),
            tz_name="Asia/Ho_Chi_Minh",
            local_day=today,
            tz_source="recorded",
            slot_label=slot_lbl,
            note=(note or "").strip() or None,
            tags_json=json.dumps(["wellness_checkin"]),
            created_at=now.replace(tzinfo=None),
        )
        db.add(checkin)
        db.commit()

        # 2. Run independent Safety Engine FIRST
        latest_dass = AdaptiveWellnessService._get_latest_dass(db, user_id)
        recent_checkins = AdaptiveWellnessService._get_recent_checkins(db, user_id)
        safety = WellnessSafetyEngine.evaluate(
            texts=[note],
            recent_mood_scores=[c.mood_score for c in recent_checkins],
            recent_energy_levels=[c.energy_level for c in recent_checkins],
            latest_dass_severity=latest_dass.severity_level if latest_dass else None,
        )

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)

        # Crisis -> never push wellness checklist tasks; return immediate safety support
        if safety.is_crisis:
            return {
                "checkin_id": checkin.id,
                "safety": safety.to_dict(),
                "proposal": None,
                "daily_plan": AdaptiveWellnessService._serialize_daily(daily),
                "message_vi": safety.message_vi,
            }

        if not wants_adjustment:
            return {
                "checkin_id": checkin.id,
                "safety": safety.to_dict(),
                "proposal": None,
                "daily_plan": AdaptiveWellnessService._serialize_daily(daily),
                "message_vi": "Đã ghi nhận trạng thái hôm nay và giữ nguyên kế hoạch hiện tại của bạn.",
            }

        # 3. Build a PENDING adjustment proposal from vetted Activity Library (DO NOT mutate `daily` yet!)
        needs = (plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"]
        proposed_activities = select_activities_for_state(
            energy_level=energy_level,
            available_minutes=available_minutes,
            needs=needs,
            max_items=3,
        )
        consents = AdaptiveWellnessService._get_consents(db, user_id)
        reason_vi, reflection_vi, ai_used = await AdaptiveWellnessService._optional_gemini_explanation(
            mood_label=mood_label,
            energy_level=energy_level,
            available_minutes=available_minutes,
            activities=proposed_activities,
            ai_sharing_allowed=consents["ai_sharing"],
        )

        # Expire older pending daily proposals for today cleanly by keeping them or creating new pending
        adj = WellnessPlanAdjustment(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=user_id,
            proposal_type="daily_adapt",
            status="pending",
            local_day=today,
            reason_vi=reason_vi,
            reflection_prompt_vi=reflection_vi,
            proposed_payload_json={
                "mood_score": mood_score,
                "mood_label": mood_label.strip(),
                "energy_level": energy_level,
                "available_minutes": available_minutes,
                "activities": proposed_activities,
            },
            safety_flags_json=safety.detected_flags or None,
            ai_generated=ai_used,
            created_at=now,
        )
        db.add(adj)
        db.commit()
        db.refresh(adj)

        return {
            "checkin_id": checkin.id,
            "safety": safety.to_dict(),
            "proposal": AdaptiveWellnessService._serialize_adjustment(adj),
            "daily_plan": AdaptiveWellnessService._serialize_daily(daily),
            "message_vi": "Mình đã chuẩn bị gợi ý điều chỉnh phù hợp cho hôm nay. Kế hoạch chỉ thay đổi khi bạn xác nhận.",
        }

    @staticmethod
    def resolve_adjustment(
        db: Session,
        user_id: str,
        adjustment_id: str,
        *,
        action: str,  # "apply" | "swap" | "keep_current"
        swap_activity_id: Optional[str] = None,
        replace_index: int = 0,
    ) -> Optional[Dict[str, Any]]:
        adj = db.execute(
            select(WellnessPlanAdjustment).where(
                WellnessPlanAdjustment.id == adjustment_id,
                WellnessPlanAdjustment.user_id == user_id,
            )
        ).scalar_one_or_none()
        if adj is None:
            return None

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        if action == "keep_current":
            adj.status = "kept_current"
            adj.confirmed_at = now
            db.commit()
            return {
                "resolved_action": "keep_current",
                "adjustment": AdaptiveWellnessService._serialize_adjustment(adj),
                "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
            }

        # Before mutating active plan, save immutable snapshot into wellness_plan_versions!
        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source=f"{adj.proposal_type}_{action}",
            summary_vi=f"Lưu phiên bản v{plan.current_version} trước khi {action} đề xuất ({adj.proposal_type}).",
            daily_plan=daily,
        )
        plan.current_version += 1

        payload = copy.deepcopy(adj.proposed_payload_json or {})

        if adj.proposal_type == "daily_adapt":
            activities = list(payload.get("activities") or [])
            if action == "swap":
                if swap_activity_id and swap_activity_id in ACTIVITY_BY_ID:
                    alt = ACTIVITY_BY_ID[swap_activity_id].to_dict()
                else:
                    existing_ids = [a["id"] for a in activities]
                    alts = select_activities_for_state(
                        energy_level=int(payload.get("energy_level") or 3),
                        available_minutes=int(payload.get("available_minutes") or 10),
                        needs=(plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind"],
                        exclude_ids=existing_ids,
                        max_items=1,
                    )
                    alt = alts[0] if alts else ACTIVITY_BY_ID["breath_446"].to_dict()

                if activities and 0 <= replace_index < len(activities):
                    activities[replace_index] = alt
                else:
                    activities = [alt]

            daily.status = "active"
            daily.mood_score = payload.get("mood_score", daily.mood_score)
            daily.mood_label = payload.get("mood_label", daily.mood_label)
            daily.energy_level = payload.get("energy_level", daily.energy_level)
            daily.available_minutes = payload.get("available_minutes", daily.available_minutes)
            daily.activities_json = activities
            daily.updated_at = now
            plan.status = "active"
            plan.updated_at = now

        elif adj.proposal_type == "weekly_review":
            if payload.get("weekly_goals"):
                plan.weekly_goals_json = payload["weekly_goals"]
            plan.last_weekly_review_at = now
            plan.updated_at = now

        elif adj.proposal_type == "monthly_review":
            if payload.get("monthly_goals"):
                plan.monthly_goals_json = payload["monthly_goals"]
            if payload.get("weekly_goals"):
                plan.weekly_goals_json = payload["weekly_goals"]
            plan.last_monthly_review_at = now
            plan.updated_at = now

        adj.status = "swapped" if action == "swap" else "applied"
        adj.confirmed_at = now
        db.commit()

        return {
            "resolved_action": action,
            "adjustment": AdaptiveWellnessService._serialize_adjustment(adj),
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def record_activity_feedback(
        db: Session,
        user_id: str,
        activity_id: str,
        *,
        outcome: str,  # completed | swapped | skipped | paused
        fit_rating: Optional[str] = None,
        reflection_note: Optional[str] = None,
        swap_activity_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        # Run Safety Engine on reflection note
        latest_dass = AdaptiveWellnessService._get_latest_dass(db, user_id)
        recent_checkins = AdaptiveWellnessService._get_recent_checkins(db, user_id)
        safety = WellnessSafetyEngine.evaluate(
            texts=[reflection_note],
            recent_mood_scores=[c.mood_score for c in recent_checkins],
            recent_energy_levels=[c.energy_level for c in recent_checkins],
            latest_dass_severity=latest_dass.severity_level if latest_dass else None,
        )

        activities = copy.deepcopy(daily.activities_json or [])
        catalog_item = get_activity_dict(activity_id, db=db)
        target_title = (catalog_item or {}).get("title") or activity_id
        target_category = (catalog_item or {}).get("category") or "breathing"

        # Always snapshot before modifying activities so zero history is lost
        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source=f"activity_{outcome}",
            summary_vi=f"Cập nhật hoạt động '{target_title}' ({outcome}).",
            daily_plan=daily,
        )
        plan.current_version += 1

        new_activities: List[Dict[str, Any]] = []
        swapped_to: Optional[Dict[str, Any]] = None
        found = False
        for act in activities:
            if act.get("id") == activity_id:
                found = True
                target_title = act.get("title") or target_title
                target_category = act.get("category") or target_category
                if outcome == "swapped":
                    if swap_activity_id:
                        swapped_to = get_activity_dict(swap_activity_id, db=db)
                    if swapped_to is None:
                        used_ids = [a.get("id") for a in activities]
                        alts = select_activities_for_state(
                            energy_level=daily.energy_level or 3,
                            available_minutes=daily.available_minutes or 10,
                            needs=(plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind"],
                            exclude_ids=used_ids,
                            max_items=1,
                            db=db,
                        )
                        swapped_to = alts[0] if alts else get_activity_dict("breath_446", db=db)
                    if swapped_to is not None:
                        new_activities.append(swapped_to)
                else:
                    act_copy = copy.deepcopy(act)
                    act_copy["status"] = outcome
                    new_activities.append(act_copy)
            else:
                new_activities.append(act)

        # Nếu người dùng hoàn thành 1 bài tập từ thư viện chưa có trong daily_plan hôm nay -> thêm luôn với trạng thái completed
        if not found and outcome == "completed" and catalog_item is not None:
            completed_copy = dict(catalog_item)
            completed_copy["status"] = "completed"
            new_activities.append(completed_copy)

        daily.activities_json = new_activities
        daily.updated_at = now
        plan.updated_at = now

        fb = WellnessActivityFeedback(
            id=generate_uuid(),
            user_id=user_id,
            daily_plan_id=daily.id,
            local_day=daily.local_day,
            activity_id=activity_id,
            activity_title=target_title,
            outcome=outcome,
            fit_rating=fit_rating,
            reflection_note=(reflection_note or "").strip() or None,
            created_at=now,
        )
        db.add(fb)
        db.commit()

        completed_today = sum(1 for a in new_activities if a.get("status") == "completed")
        encouragement_vi = AdaptiveWellnessService._build_completion_encouragement(
            outcome=outcome,
            activity_title=target_title,
            category=target_category,
            completed_today=completed_today,
        )
        used_or_done_ids = [a.get("id") for a in new_activities if a.get("status") == "completed" or a.get("id") == activity_id]
        next_recommendations = select_activities_for_state(
            energy_level=daily.energy_level or 3,
            available_minutes=max(10, int(daily.available_minutes or 15)),
            needs=(plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"],
            exclude_ids=[uid for uid in used_or_done_ids if uid],
            max_items=3,
            db=db,
        )

        overview = AdaptiveWellnessService.get_full_overview(db, user_id)
        return {
            "feedback_id": fb.id,
            "swapped_to": swapped_to,
            "safety": safety.to_dict(),
            "daily_plan": overview["daily_plan"],
            "overview": overview,
            "encouragement_vi": encouragement_vi,
            "completed_today_count": completed_today,
            "next_recommendations": next_recommendations,
        }

    @staticmethod
    def _build_completion_encouragement(
        *,
        outcome: str,
        activity_title: str,
        category: str,
        completed_today: int,
    ) -> str:
        if outcome == "skipped":
            return (
                "Không sao cả — lắng nghe giới hạn của mình và tạm bỏ qua bài tập chưa phù hợp "
                "cũng là một cách tự chăm sóc rất tôn trọng bản thân. Bạn có thể chọn bài nhẹ hơn bên dưới nhé."
            )
        if outcome != "completed":
            return "Đã cập nhật trạng thái hoạt động của bạn hôm nay."

        by_cat = {
            "breathing": "Tuyệt vời! Bạn vừa dành thời gian điều hòa hơi thở và gửi tín hiệu an toàn cho hệ thần kinh.",
            "grounding": "Làm rất tốt! Bạn vừa kéo tâm trí trở về hiện tại thật vững vàng.",
            "sleep_hygiene": "Rất đáng khen! Những bước nhỏ này đang âm thầm nuôi dưỡng một giấc ngủ sâu hơn cho bạn.",
            "gentle_movement": "Xuất sắc! Cơ thể bạn vừa được thả lỏng và nạp lại nguồn năng lượng tươi mới.",
            "focus_study": "Rất ấn tượng! Bạn đã chủ động nắm lại nhịp tập trung thay vì để áp lực cuốn đi.",
            "reflection": "Cảm ơn bạn đã lắng nghe chính mình một cách chân thành và dịu dàng.",
            "rest_social": "Đáng tự hào lắm! Bạn đã biết chăm sóc và bảo vệ nguồn năng lượng tinh thần của mình.",
            "lifestyle_rhythm": "Rất đáng khen! Những thói quen đời thường nhỏ bé này đang nuôi dưỡng nhịp sinh học khỏe mạnh cho bạn từng ngày.",
        }
        lead = by_cat.get(category, f"Tuyệt vời! Bạn vừa hoàn thành '{activity_title}'.")
        if completed_today >= 3:
            return f"{lead} Hôm nay bạn đã hoàn thành {completed_today} hoạt động rồi — một nhịp chăm sóc bản thân thật bền bỉ!"
        if completed_today == 2:
            return f"{lead} Đây là hoạt động thứ 2 bạn hoàn thành hôm nay, cố gắng giữ nhịp nhẹ nhàng này nhé!"
        return f"{lead} Mỗi bước nhỏ như thế này đều tạo nên khác biệt tích cực cho tâm trí bạn."

    @staticmethod
    def add_activity_to_today(
        db: Session,
        user_id: str,
        activity_id: str,
        *,
        preferred_slot: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Thêm 1 bài tập từ thư viện/AI/gợi ý tiếp theo vào đúng buổi Sáng/Trưa/Tối trong lộ trình hôm nay (idempotent)."""
        from app.services.wellness_roadmap_service import (
            SLOT_META,
            infer_best_slot_for_exercise,
            resolve_activity_image_url,
        )

        act_dict = get_activity_dict(activity_id, db=db)
        if act_dict is None:
            raise ValueError("Không tìm thấy bài tập này trong thư viện.")

        assigned_slot = (
            preferred_slot
            if preferred_slot in ("morning", "midday", "evening")
            else infer_best_slot_for_exercise(act_dict)
        )
        slot_label_vi = SLOT_META[assigned_slot]["label_vi"]
        act_dict["slot"] = assigned_slot
        act_dict["kind"] = "exercise"
        act_dict["source"] = "user_added"
        act_dict["image_url"] = resolve_activity_image_url(act_dict)

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        activities = copy.deepcopy(daily.activities_json or [])
        already = next((a for a in activities if a.get("id") == activity_id), None)
        if already is None:
            AdaptiveWellnessService._save_version_snapshot(
                db,
                plan,
                change_source="activity_added",
                summary_vi=f"Thêm bài tập '{act_dict['title']}' vào {slot_label_vi}.",
                daily_plan=daily,
            )
            plan.current_version += 1
            act_dict["status"] = "pending"
            activities.append(act_dict)
            daily.activities_json = activities
            daily.status = "active"
            daily.updated_at = now
            plan.status = "active"
            plan.updated_at = now
            db.commit()
            msg = f"Đã thêm bài tập '{act_dict['title']}' vào nhóm {slot_label_vi} trong lộ trình hôm nay!"
        else:
            changed = False
            if already.get("status") != "pending":
                already["status"] = "pending"
                changed = True
            if preferred_slot in ("morning", "midday", "evening") and already.get("slot") != preferred_slot:
                already["slot"] = preferred_slot
                changed = True
            elif not already.get("slot"):
                already["slot"] = assigned_slot
                changed = True
            if changed:
                daily.activities_json = activities
                daily.updated_at = now
                db.commit()
            eff_slot = already.get("slot") or assigned_slot
            eff_label = SLOT_META.get(eff_slot, SLOT_META["midday"])["label_vi"]
            msg = f"Bài tập '{act_dict['title']}' đã sẵn sàng trong nhóm {eff_label} hôm nay."

        return {
            "added_activity": act_dict,
            "assigned_slot": assigned_slot,
            "assigned_slot_label_vi": slot_label_vi,
            "message_vi": msg,
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def schedule_from_analysis(
        db: Session,
        user_id: str,
        *,
        focus_areas: Sequence[str],
        activity_ids: Sequence[str],
        preferred_pace: str = "gentle",
        daily_time_minutes: int = 15,
        analysis_summary: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Lên lịch trực tiếp từ kết quả Phân tích cảm xúc sâu AI vào Lộ trình chăm sóc."""
        from app.services.wellness_roadmap_service import (
            compute_overall_wellbeing_score,
            infer_best_slot_for_exercise,
            resolve_activity_image_url,
        )

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        clean_focus = [f for f in focus_areas if f] or ["calm_mind", "daily_rhythm"]
        clean_pace = preferred_pace if preferred_pace in ("ultra_gentle", "gentle", "moderate") else "gentle"
        clean_mins = max(5, min(60, int(daily_time_minutes or 15)))

        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source="deep_analysis_schedule",
            summary_vi="Lưu phiên bản trước khi lên lịch lộ trình chăm sóc từ kết quả Phân tích cảm xúc AI.",
            daily_plan=daily,
        )

        selected: List[Dict[str, Any]] = []
        seen: set[str] = set()
        for aid in activity_ids:
            if aid in seen:
                continue
            item = get_activity_dict(aid, db=db)
            if item is not None:
                item["status"] = "pending"
                item["kind"] = "exercise"
                item["source"] = "ai_roadmap"
                item["slot"] = infer_best_slot_for_exercise(item)
                item["image_url"] = resolve_activity_image_url(item)
                selected.append(item)
                seen.add(aid)
            if len(selected) >= 4:
                break

        if not selected:
            selected = select_activities_for_state(
                energy_level=2 if clean_pace == "ultra_gentle" else 3,
                available_minutes=clean_mins,
                needs=clean_focus,
                max_items=3,
                db=db,
            )
            for item in selected:
                item["kind"] = "exercise"
                item["source"] = "ai_roadmap"
                item["slot"] = infer_best_slot_for_exercise(item)
                item["image_url"] = resolve_activity_image_url(item)

        signals = aggregate_wellness_signals(db, user_id)
        decision = decide_plan_adjustment(signals)
        overall = compute_overall_wellbeing_score(signals, decision)

        existing_np = copy.deepcopy(plan.needs_profile_json or {})
        existing_np.update(
            {
                "focus_areas": clean_focus,
                "daily_time_minutes": clean_mins,
                "preferred_pace": clean_pace,
                "personal_note": (analysis_summary or "Lên lịch tự động từ phiên Phân tích cảm xúc AI.")[:500],
                "roadmap_baseline_score": int(overall["score"]),
                "roadmap_baseline_at": now.isoformat(),
            }
        )

        weekly_goals, monthly_goals = AdaptiveWellnessService._build_baseline_goals(clean_focus, clean_pace)
        plan.current_version += 1
        plan.status = "active"
        plan.needs_profile_json = existing_np
        plan.weekly_goals_json = weekly_goals
        plan.monthly_goals_json = monthly_goals
        plan.updated_at = now

        daily.status = "active"
        daily.available_minutes = clean_mins
        daily.activities_json = selected
        daily.updated_at = now
        db.commit()

        return {
            "scheduled_count": len(selected),
            "message_vi": (
                f"Đã lên lịch {len(selected)} bài tập chi tiết từ kết quả Phân tích cảm xúc AI "
                "vào Lộ trình chăm sóc hôm nay của bạn!"
            ),
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def customize_roadmap_by_prompt(
        db: Session,
        user_id: str,
        *,
        prompt: str,
    ) -> Dict[str, Any]:
        """Tùy chỉnh lộ trình Sáng · Trưa · Tối theo câu lệnh tự nhiên (Prompt AI)."""
        from app.services.wellness_roadmap_service import customize_roadmap_by_prompt as _customize

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        res = _customize(db, user_id, plan=plan, daily=daily, prompt=prompt)
        res["overview"] = AdaptiveWellnessService.get_full_overview(db, user_id)
        return res

    @staticmethod
    def evaluate_weekly_auto_adjust(
        db: Session,
        user_id: str,
        *,
        force_check: bool = False,
    ) -> Dict[str, Any]:
        """Kiểm tra & tự động điều chỉnh lộ trình theo 2 mốc điểm cảm xúc hàng tuần."""
        from app.services.wellness_roadmap_service import (
            compute_overall_wellbeing_score,
            evaluate_weekly_roadmap_thresholds,
        )

        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        signals = aggregate_wellness_signals(db, user_id)
        decision = decide_plan_adjustment(signals)
        overall = compute_overall_wellbeing_score(signals, decision)
        cal = evaluate_weekly_roadmap_thresholds(
            db,
            user_id,
            plan=plan,
            daily=daily,
            overall_score=int(overall["score"]),
            force_check=force_check,
        )
        return {
            "weekly_calibration": cal,
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def sync_roadmap_from_companion(
        db: Session,
        user_id: str,
        *,
        topics: Sequence[str] = (),
        summary_vi: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Tự động sắp xếp lại Lộ trình Sáng · Trưa · Tối sau phiên trò chuyện AI Tâm sự."""
        from app.services.wellness_library import recommend_exercises_for_topics

        topic_to_focus = {
            "sleep": "sleep_rest",
            "work": "daily_rhythm",
            "study": "daily_rhythm",
            "anxiety": "calm_mind",
            "stress": "calm_mind",
            "romance": "emotional_clarity",
            "family": "social_connection",
            "loneliness": "social_connection",
            "finance": "calm_mind",
        }
        focus_areas: List[str] = []
        for t in topics:
            mapped = topic_to_focus.get(str(t).lower())
            if mapped and mapped not in focus_areas:
                focus_areas.append(mapped)
        if not focus_areas:
            focus_areas = ["calm_mind", "daily_rhythm"]

        rec_ex = recommend_exercises_for_topics(db, topics=list(topics) or ["anxiety"], limit=3)
        ex_ids = [ex["id"] for ex in rec_ex if ex.get("id")]
        signals = aggregate_wellness_signals(db, user_id)
        decision = decide_plan_adjustment(signals)
        pace = decision.get("recommended_pace") or "gentle"
        if pace not in ("ultra_gentle", "gentle", "moderate"):
            pace = "gentle"

        return AdaptiveWellnessService.schedule_from_analysis(
            db,
            user_id,
            focus_areas=focus_areas,
            activity_ids=ex_ids,
            preferred_pace=pace,
            daily_time_minutes=15 if pace != "ultra_gentle" else 10,
            analysis_summary=summary_vi
            or "Lộ trình Sáng · Trưa · Tối được đồng bộ tự động từ phiên trò chuyện cùng AI Tâm sự.",
        )

    @staticmethod
    def activate_low_energy_day(db: Session, user_id: str) -> Dict[str, Any]:
        """Compassionate 'Hôm nay mình không đủ sức' mode: pure rest or 1 optional 3-min micro-breath."""
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source="low_energy_rest",
            summary_vi="Chuyển hôm nay sang chế độ nghỉ ngơi nhẹ (không đủ sức).",
            daily_plan=daily,
        )
        plan.current_version += 1
        daily.status = "low_energy_rest"
        daily.energy_level = 1
        daily.available_minutes = 3
        daily.activities_json = [ACTIVITY_BY_ID["warm_water_pause"].to_dict(duration_override=3)]
        daily.updated_at = now
        plan.updated_at = now
        db.commit()

        return {
            "message_vi": (
                "Không sao cả — hôm nay bạn hoàn toàn có quyền nghỉ ngơi. "
                "Lịch trình đã được chuyển sang chế độ cực nhẹ (không trừ điểm, không mất chuỗi)."
            ),
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def set_pause_state(db: Session, user_id: str, *, paused: bool) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        now = _utc_now()

        AdaptiveWellnessService._save_version_snapshot(
            db,
            plan,
            change_source="pause" if paused else "resume",
            summary_vi="Tạm nghỉ lộ trình tự chăm sóc." if paused else "Quay lại lộ trình tự chăm sóc.",
            daily_plan=daily,
        )
        plan.current_version += 1
        plan.status = "paused" if paused else "active"
        plan.paused_at = now if paused else None
        plan.updated_at = now
        daily.status = "paused" if paused else "active"
        daily.updated_at = now
        db.commit()

        return {
            "status": plan.status,
            "message_vi": (
                "Đã tạm nghỉ lộ trình. Toàn bộ lịch sử của bạn vẫn được giữ nguyên và bạn có thể quay lại bất cứ lúc nào."
                if paused
                else "Chào mừng bạn quay lại! Hãy bắt đầu thật nhẹ nhàng theo năng lượng hôm nay nhé."
            ),
            "overview": AdaptiveWellnessService.get_full_overview(db, user_id),
        }

    @staticmethod
    def get_weekly_review(db: Session, user_id: str) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        consents = AdaptiveWellnessService._get_consents(db, user_id)
        cutoff = _utc_now() - timedelta(days=7)

        feedbacks = list(
            db.execute(
                select(WellnessActivityFeedback)
                .where(
                    WellnessActivityFeedback.user_id == user_id,
                    WellnessActivityFeedback.created_at >= cutoff,
                )
                .order_by(desc(WellnessActivityFeedback.created_at))
            )
            .scalars()
            .all()
        )

        counts = {"completed": 0, "swapped": 0, "skipped": 0, "paused": 0}
        helpful_items: List[str] = []
        unfit_items: List[str] = []
        for fb in feedbacks:
            if fb.outcome in counts:
                counts[fb.outcome] += 1
            if fb.fit_rating == "helpful":
                helpful_items.append(fb.activity_title)
            elif fb.fit_rating in {"too_hard", "not_relevant"}:
                unfit_items.append(fb.activity_title)

        # Mood trend ONLY if user gave analytics consent AND >= 2 check-ins exist
        recent_checkins = AdaptiveWellnessService._get_recent_checkins(db, user_id, days=7)
        mood_trend: Optional[Dict[str, Any]] = None
        if consents["analytics"] and len(recent_checkins) >= 2:
            scores = [c.mood_score for c in recent_checkins]
            energies = [c.energy_level for c in recent_checkins]
            mood_trend = {
                "checkins_count": len(recent_checkins),
                "average_mood": round(sum(scores) / len(scores), 1),
                "average_energy": round(sum(energies) / len(energies), 1),
                "note_vi": "Xu hướng phản ánh cảm nhận tự báo cáo trong 7 ngày qua, không phải đánh giá hồi phục lâm sàng.",
            }

        suggested_note = (
            "Một số hoạt động tuần qua hơi nặng sức — tuần tới mình gợi ý ưu tiên các hoạt động 3–5 phút nhẹ nhàng hơn."
            if unfit_items
            else "Bạn có thể giữ nhịp nhẹ nhàng hiện tại hoặc điều chỉnh mục tiêu tuần tới cho sát với lịch sinh hoạt hơn."
        )

        return {
            "period_days": 7,
            "activity_summary": counts,
            "helpful_activities": list(dict.fromkeys(helpful_items)),
            "unfit_activities": list(dict.fromkeys(unfit_items)),
            "mood_trend_available": mood_trend is not None,
            "mood_trend": mood_trend,
            "analytics_consent": consents["analytics"],
            "weekly_goals": list(plan.weekly_goals_json or []),
            "suggested_adjustment_vi": suggested_note,
            "non_recovery_disclaimer_vi": (
                "Số lượng hoạt động đã đánh dấu KHÔNG phải thước đo mức độ khỏi bệnh hay hồi phục lâm sàng. "
                "Điều quan trọng là trải nghiệm thực tế và cảm giác phù hợp của bạn."
            ),
        }

    @staticmethod
    def propose_weekly_adjustment(db: Session, user_id: str, focus_areas: Optional[Sequence[str]] = None) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        review = AdaptiveWellnessService.get_weekly_review(db, user_id)
        areas = list(focus_areas) if focus_areas else ((plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"])
        pace = "ultra_gentle" if review["unfit_activities"] else (plan.needs_profile_json or {}).get("preferred_pace", "gentle")
        new_weekly, _ = AdaptiveWellnessService._build_baseline_goals(areas, pace)

        adj = WellnessPlanAdjustment(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=user_id,
            proposal_type="weekly_review",
            status="pending",
            reason_vi=review["suggested_adjustment_vi"],
            reflection_prompt_vi="Tuần tới có yếu tố nào (công việc, giấc ngủ, năng lượng) bạn muốn ưu tiên bảo vệ nhất?",
            proposed_payload_json={"weekly_goals": new_weekly, "preferred_pace": pace},
            ai_generated=False,
            created_at=_utc_now(),
        )
        db.add(adj)
        db.commit()
        db.refresh(adj)
        return AdaptiveWellnessService._serialize_adjustment(adj)

    @staticmethod
    def get_monthly_review(db: Session, user_id: str) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        cutoff = _utc_now() - timedelta(days=30)

        dass_rows = list(
            db.execute(
                select(ScreeningResult)
                .where(ScreeningResult.user_id == user_id)
                .order_by(desc(ScreeningResult.created_at))
                .limit(5)
            )
            .scalars()
            .all()
        )
        dass_history = [
            {
                "id": r.id,
                "questionnaire_code": r.questionnaire_code,
                "score": r.score,
                "max_score": r.max_score,
                "severity_level": r.severity_level,
                "severity_label_vi": getattr(r, "severity_label_vi", None) or r.severity_level,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in dass_rows
        ]

        versions_count = len(
            db.execute(
                select(WellnessPlanVersion).where(
                    WellnessPlanVersion.user_id == user_id,
                    WellnessPlanVersion.created_at >= cutoff,
                )
            )
            .scalars()
            .all()
        )

        return {
            "period_days": 30,
            "monthly_goals": list(plan.monthly_goals_json or []),
            "plan_adjustments_in_month": versions_count,
            "dass_history": dass_history,
            "support_reassessment_prompt_vi": (
                "Sau một chặng đường, bạn có muốn đánh giá lại nhu cầu tự chăm sóc hoặc kết nối cùng chuyên gia tâm lý? "
                "Lưu ý: Bạn có thể gặp chuyên gia bất cứ lúc nào, hoàn toàn không cần chờ đủ 30 ngày."
            ),
            "disclaimer_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }

    @staticmethod
    def propose_monthly_adjustment(db: Session, user_id: str, focus_areas: Optional[Sequence[str]] = None) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        areas = list(focus_areas) if focus_areas else ((plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "sleep_rest"])
        pace = (plan.needs_profile_json or {}).get("preferred_pace", "gentle")
        new_weekly, new_monthly = AdaptiveWellnessService._build_baseline_goals(areas, pace)

        adj = WellnessPlanAdjustment(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=user_id,
            proposal_type="monthly_review",
            status="pending",
            reason_vi="Gợi ý làm mới mục tiêu tháng dựa trên nhu cầu bạn vừa cập nhật. Kế hoạch chỉ thay đổi khi bạn xác nhận.",
            reflection_prompt_vi="Điều gì trong tháng qua giúp bạn thấy được nâng đỡ nhiều nhất?",
            proposed_payload_json={"weekly_goals": new_weekly, "monthly_goals": new_monthly},
            ai_generated=False,
            created_at=_utc_now(),
        )
        db.add(adj)
        db.commit()
        db.refresh(adj)
        return AdaptiveWellnessService._serialize_adjustment(adj)

    @staticmethod
    def list_versions(db: Session, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        rows = db.execute(
            select(WellnessPlanVersion)
            .where(WellnessPlanVersion.user_id == user_id)
            .order_by(desc(WellnessPlanVersion.created_at))
            .limit(limit)
        ).scalars().all()
        return [
            {
                "id": r.id,
                "version_number": r.version_number,
                "change_source": r.change_source,
                "summary_vi": r.summary_vi,
                "snapshot": r.snapshot_json,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]

    @staticmethod
    def _serialize_daily(daily: WellnessDailyPlan, db: Optional[Session] = None) -> Dict[str, Any]:
        catalog_map = {a["id"]: a for a in list_library_dicts(db, include_inactive=True)}
        enriched: List[Dict[str, Any]] = []
        for raw in list(daily.activities_json or []):
            act = copy.deepcopy(raw)
            cat_item = catalog_map.get(act.get("id"))
            if cat_item:
                # Đồng bộ video_url, guide_steps, description_vi, target_audiences mới nhất từ thư viện/Admin
                act["title"] = cat_item.get("title") or act.get("title")
                act["short_description"] = cat_item.get("short_description") or act.get("short_description") or ""
                act["description_vi"] = act["short_description"]
                act["guide_steps"] = list(cat_item.get("guide_steps") or act.get("guide_steps") or [])
                act["video_url"] = cat_item.get("video_url")
                act["target_audiences"] = list(cat_item.get("target_audiences") or ["Mọi đối tượng"])
                act["effort_level"] = cat_item.get("energy_required") or act.get("energy_required") or "low"
                act["energy_required"] = act["effort_level"]
            else:
                desc = act.get("description_vi") or act.get("short_description") or ""
                act["short_description"] = desc
                act["description_vi"] = desc
                act["effort_level"] = act.get("effort_level") or act.get("energy_required") or "low"
                act.setdefault("guide_steps", [])
                act.setdefault("target_audiences", ["Mọi đối tượng"])
                act.setdefault("video_url", None)
            act.setdefault("status", "pending")
            enriched.append(act)

        return {
            "id": daily.id,
            "local_day": daily.local_day,
            "status": daily.status,
            "mood_score": daily.mood_score,
            "mood_label": daily.mood_label,
            "energy_level": daily.energy_level,
            "available_minutes": daily.available_minutes,
            "activities": enriched,
            "updated_at": daily.updated_at.isoformat() if daily.updated_at else None,
        }

    @staticmethod
    def _serialize_adjustment(adj: WellnessPlanAdjustment) -> Dict[str, Any]:
        return {
            "id": adj.id,
            "proposal_type": adj.proposal_type,
            "status": adj.status,
            "local_day": adj.local_day,
            "reason_vi": adj.reason_vi,
            "reflection_prompt_vi": adj.reflection_prompt_vi,
            "proposed_payload": adj.proposed_payload_json,
            "ai_generated": bool(adj.ai_generated),
            "confirmed_at": adj.confirmed_at.isoformat() if adj.confirmed_at else None,
            "created_at": adj.created_at.isoformat() if adj.created_at else None,
        }

    @staticmethod
    def get_full_overview(
        db: Session,
        user_id: str,
        *,
        local_hour: Optional[int] = None,
    ) -> Dict[str, Any]:
        plan = AdaptiveWellnessService.get_or_bootstrap_plan(db, user_id)
        daily = AdaptiveWellnessService.get_or_create_today_daily_plan(db, plan)
        latest_dass = AdaptiveWellnessService._get_latest_dass(db, user_id)
        recent_checkins = AdaptiveWellnessService._get_recent_checkins(db, user_id)
        safety = WellnessSafetyEngine.evaluate(
            recent_mood_scores=[c.mood_score for c in recent_checkins],
            recent_energy_levels=[c.energy_level for c in recent_checkins],
            latest_dass_severity=latest_dass.severity_level if latest_dass else None,
        )

        pending_adjs = list(
            db.execute(
                select(WellnessPlanAdjustment)
                .where(
                    WellnessPlanAdjustment.user_id == user_id,
                    WellnessPlanAdjustment.status == "pending",
                )
                .order_by(desc(WellnessPlanAdjustment.created_at))
                .limit(5)
            )
            .scalars()
            .all()
        )

        signals = aggregate_wellness_signals(db, user_id)
        signal_decision = decide_plan_adjustment(signals)
        time_ctx = get_time_of_day_context(local_hour)
        annotated_library = annotate_library_with_time_of_day(
            list_library_dicts(db),
            local_hour=time_ctx["local_hour"],
        )
        time_recommended = recommend_for_time_of_day(
            db,
            local_hour=time_ctx["local_hour"],
            limit=4,
        )
        serialized_daily = AdaptiveWellnessService._serialize_daily(daily, db=db)
        roadmap = build_multi_horizon_roadmap(
            db,
            user_id,
            plan=plan,
            daily=daily,
            serialized_daily_activities=serialized_daily["activities"],
            signals=signals,
            decision=signal_decision,
            local_hour=time_ctx["local_hour"],
        )

        return {
            "plan": {
                "id": plan.id,
                "status": plan.status,
                "current_version": plan.current_version,
                "needs_profile": plan.needs_profile_json,
                "baseline_plan": plan.baseline_plan_json,
                "weekly_goals": list(plan.weekly_goals_json or []),
                "monthly_goals": list(plan.monthly_goals_json or []),
                "updated_at": plan.updated_at.isoformat() if plan.updated_at else None,
            },
            "daily_plan": serialized_daily,
            "roadmap": roadmap,
            "pending_adjustments": [AdaptiveWellnessService._serialize_adjustment(a) for a in pending_adjs],
            "weekly_review": AdaptiveWellnessService.get_weekly_review(db, user_id),
            "monthly_review": AdaptiveWellnessService.get_monthly_review(db, user_id),
            "safety": safety.to_dict(),
            "signal_decision": signal_decision,
            "time_context": {
                "period": time_ctx["period"],
                "local_hour": time_ctx["local_hour"],
                "label_vi": time_ctx["label_vi"],
                "window_vi": time_ctx["window_vi"],
                "headline_vi": time_ctx["headline_vi"],
                "rationale_vi": time_ctx["rationale_vi"],
                "preferred_categories": time_ctx["preferred_categories"],
                "recommended_activities": time_recommended,
            },
            "activity_library": annotated_library,
            "disclaimer_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }
