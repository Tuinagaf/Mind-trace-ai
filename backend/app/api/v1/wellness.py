"""Adaptive Wellness Plan API v1 Router."""

from __future__ import annotations

from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.services.wellness_library import (
    annotate_library_with_time_of_day,
    get_time_of_day_context,
    list_library_dicts,
    recommend_for_time_of_day,
)
from app.services.wellness_service import AdaptiveWellnessService
from app.services.wellness_roadmap_service import evaluate_roadmap_readiness

router = APIRouter(prefix="/wellness", tags=["Adaptive Wellness Plan"])


class BaselineIn(BaseModel):
    focus_areas: List[str] = Field(default_factory=lambda: ["calm_mind", "daily_rhythm"])
    daily_time_minutes: int = Field(default=10, ge=3, le=60)
    preferred_pace: Literal["ultra_gentle", "gentle", "moderate"] = "gentle"
    personal_note: Optional[str] = Field(default=None, max_length=500)


class DailyCheckinIn(BaseModel):
    mood_score: int = Field(..., ge=1, le=5)
    mood_label: str = Field(..., min_length=1, max_length=50)
    energy_level: int = Field(..., ge=1, le=5)
    available_minutes: int = Field(default=10, ge=2, le=60)
    note: Optional[str] = Field(default=None, max_length=500)
    wants_adjustment: bool = True


class ResolveAdjustmentIn(BaseModel):
    action: Literal["apply", "swap", "keep_current"]
    swap_activity_id: Optional[str] = None
    replace_index: int = Field(default=0, ge=0, le=5)


class ActivityFeedbackIn(BaseModel):
    outcome: Literal["completed", "swapped", "skipped", "paused"]
    fit_rating: Optional[Literal["helpful", "too_hard", "not_relevant", "neutral"]] = None
    reflection_note: Optional[str] = Field(default=None, max_length=500)
    swap_activity_id: Optional[str] = None


class ReviewProposalIn(BaseModel):
    focus_areas: Optional[List[str]] = None


class AddDailyActivityIn(BaseModel):
    activity_id: str = Field(..., min_length=1, max_length=64)
    preferred_slot: Optional[Literal["morning", "midday", "evening"]] = None


class CustomizeRoadmapPromptIn(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=600)


class WeeklyEvaluateIn(BaseModel):
    force_check: bool = False


class ScheduleFromAnalysisIn(BaseModel):
    focus_areas: List[str] = Field(default_factory=lambda: ["calm_mind", "daily_rhythm"])
    activity_ids: List[str] = Field(default_factory=list)
    preferred_pace: Literal["ultra_gentle", "gentle", "moderate"] = "gentle"
    daily_time_minutes: int = Field(default=15, ge=5, le=60)
    analysis_summary: Optional[str] = Field(default=None, max_length=500)


class SyncFromChatIn(BaseModel):
    topics: List[str] = Field(default_factory=list)
    summary_vi: Optional[str] = Field(default=None, max_length=500)


@router.get("/plan")
def get_wellness_plan(
    local_hour: Optional[int] = Query(default=None, ge=0, le=23),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return AdaptiveWellnessService.get_full_overview(db, current_user.id, local_hour=local_hour)


@router.get("/library")
def get_activity_library(
    local_hour: Optional[int] = Query(default=None, ge=0, le=23),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    time_ctx = get_time_of_day_context(local_hour)
    items = annotate_library_with_time_of_day(
        list_library_dicts(db),
        local_hour=time_ctx["local_hour"],
    )
    recommended = recommend_for_time_of_day(db, local_hour=time_ctx["local_hour"], limit=4)
    return {
        "items": items,
        "time_context": {
            "period": time_ctx["period"],
            "local_hour": time_ctx["local_hour"],
            "label_vi": time_ctx["label_vi"],
            "window_vi": time_ctx["window_vi"],
            "headline_vi": time_ctx["headline_vi"],
            "rationale_vi": time_ctx["rationale_vi"],
            "preferred_categories": time_ctx["preferred_categories"],
            "recommended_activities": recommended,
        },
    }


@router.post("/baseline")
def upsert_baseline_plan(
    payload: BaselineIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.create_or_update_baseline(
        db,
        current_user.id,
        focus_areas=payload.focus_areas,
        daily_time_minutes=payload.daily_time_minutes,
        preferred_pace=payload.preferred_pace,
        personal_note=payload.personal_note,
    )


@router.post("/daily/checkin")
async def daily_checkin(
    payload: DailyCheckinIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return await AdaptiveWellnessService.checkin_and_propose_daily(
        db,
        current_user.id,
        mood_score=payload.mood_score,
        mood_label=payload.mood_label,
        energy_level=payload.energy_level,
        available_minutes=payload.available_minutes,
        note=payload.note,
        wants_adjustment=payload.wants_adjustment,
    )


@router.post("/adjustments/{adjustment_id}/resolve")
def resolve_adjustment(
    adjustment_id: str,
    payload: ResolveAdjustmentIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    res = AdaptiveWellnessService.resolve_adjustment(
        db,
        current_user.id,
        adjustment_id,
        action=payload.action,
        swap_activity_id=payload.swap_activity_id,
        replace_index=payload.replace_index,
    )
    if res is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy đề xuất điều chỉnh này cho tài khoản của bạn.",
        )
    return res


@router.post("/daily/activities/{activity_id}/feedback")
def record_activity_feedback(
    activity_id: str,
    payload: ActivityFeedbackIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.record_activity_feedback(
        db,
        current_user.id,
        activity_id,
        outcome=payload.outcome,
        fit_rating=payload.fit_rating,
        reflection_note=payload.reflection_note,
        swap_activity_id=payload.swap_activity_id,
    )


@router.post("/daily/activities/add")
def add_daily_activity(
    payload: AddDailyActivityIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    try:
        return AdaptiveWellnessService.add_activity_to_today(
            db,
            current_user.id,
            payload.activity_id,
            preferred_slot=payload.preferred_slot,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))


@router.post("/schedule-from-analysis")
def schedule_wellness_from_analysis(
    payload: ScheduleFromAnalysisIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.schedule_from_analysis(
        db,
        current_user.id,
        focus_areas=payload.focus_areas,
        activity_ids=payload.activity_ids,
        preferred_pace=payload.preferred_pace,
        daily_time_minutes=payload.daily_time_minutes,
        analysis_summary=payload.analysis_summary,
    )


@router.get("/readiness")
def get_roadmap_readiness(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return evaluate_roadmap_readiness(db, current_user.id)


@router.post("/roadmap/sync-from-chat")
def sync_roadmap_from_chat(
    payload: SyncFromChatIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.sync_roadmap_from_companion(
        db,
        current_user.id,
        topics=payload.topics,
        summary_vi=payload.summary_vi,
    )


@router.post("/roadmap/customize")
def customize_roadmap_prompt(
    payload: CustomizeRoadmapPromptIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    try:
        return AdaptiveWellnessService.customize_roadmap_by_prompt(
            db, current_user.id, prompt=payload.prompt
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))


@router.post("/roadmap/weekly-evaluate")
def evaluate_roadmap_weekly(
    payload: WeeklyEvaluateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.evaluate_weekly_auto_adjust(
        db, current_user.id, force_check=payload.force_check
    )


@router.post("/daily/low-energy")
def activate_low_energy_mode(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.activate_low_energy_day(db, current_user.id)


@router.post("/pause")
def pause_wellness_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.set_pause_state(db, current_user.id, paused=True)


@router.post("/resume")
def resume_wellness_plan(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.set_pause_state(db, current_user.id, paused=False)


@router.get("/reviews/weekly")
def get_weekly_review(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return AdaptiveWellnessService.get_weekly_review(db, current_user.id)


@router.post("/reviews/weekly/propose")
def propose_weekly_review(
    payload: ReviewProposalIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.propose_weekly_adjustment(
        db, current_user.id, focus_areas=payload.focus_areas
    )


@router.get("/reviews/monthly")
def get_monthly_review(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return AdaptiveWellnessService.get_monthly_review(db, current_user.id)


@router.post("/reviews/monthly/propose")
def propose_monthly_review(
    payload: ReviewProposalIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    return AdaptiveWellnessService.propose_monthly_adjustment(
        db, current_user.id, focus_areas=payload.focus_areas
    )


@router.get("/versions")
def list_plan_versions(
    limit: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {"items": AdaptiveWellnessService.list_versions(db, current_user.id, limit=limit)}
