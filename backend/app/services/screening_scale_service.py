from datetime import datetime, timezone
from typing import Any
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.screening_scale import ScreeningScale

SCALE_MAX_SCORE = {
    "PHQ-9": 27,
    "GAD-7": 21,
}


def _validate_score_range(scale_code: str, score: int) -> int:
    max_allowed = SCALE_MAX_SCORE.get(scale_code)
    if max_allowed is None:
        raise ValueError(f"Thang đo không hợp lệ: {scale_code}")
    if score < 0 or score > max_allowed:
        raise ValueError(f"Điểm {scale_code} phải nằm trong khoảng 0–{max_allowed}.")
    return max_allowed


def validate_scale_thresholds(scale_code: str, thresholds: list[dict[str, Any]]) -> list[dict[str, Any]]:
    max_allowed = SCALE_MAX_SCORE.get(scale_code)
    if max_allowed is None:
        raise ValueError(f"Thang đo không hợp lệ: {scale_code}")
    if not thresholds:
        raise ValueError("Danh sách ngưỡng không được rỗng.")

    ordered = sorted(thresholds, key=lambda item: (item["min_score"], item["max_score"]))
    if ordered[0]["min_score"] != 0 or ordered[-1]["max_score"] != max_allowed:
        raise ValueError(f"Ngưỡng {scale_code} bị chồng lấp hoặc có khoảng trống (phải phủ kín 0–{max_allowed}).")

    for idx, item in enumerate(ordered):
        if item["min_score"] > item["max_score"]:
            raise ValueError("min_score không được lớn hơn max_score.")
        if idx > 0:
            prev = ordered[idx - 1]
            if prev["max_score"] >= item["min_score"] or prev["max_score"] + 1 != item["min_score"]:
                raise ValueError("Ngưỡng điểm bị chồng lấp hoặc có khoảng trống.")
    return ordered


def publish_scale_thresholds(
    db: Session,
    scale_code: str,
    thresholds: list[dict[str, Any]],
    source: str,
    approved_by: str,
) -> list[ScreeningScale]:
    ordered = validate_scale_thresholds(scale_code, thresholds)
    current_max_ver = (
        db.query(func.max(ScreeningScale.version))
        .filter(ScreeningScale.scale_code == scale_code)
        .scalar()
        or 0
    )
    next_ver = current_max_ver + 1

    db.query(ScreeningScale).filter(
        ScreeningScale.scale_code == scale_code,
        ScreeningScale.status == "published",
    ).update({"status": "archived"}, synchronize_session=False)

    now = datetime.now(timezone.utc)
    created: list[ScreeningScale] = []
    for item in ordered:
        row = ScreeningScale(
            scale_code=scale_code,
            version=next_ver,
            min_score=item["min_score"],
            max_score=item["max_score"],
            level_label=item["level_label"],
            recommendation=item.get("recommendation", ""),
            source=source,
            status="published",
            approved_by=approved_by,
            approved_at=now,
        )
        db.add(row)
        created.append(row)
    db.commit()
    for row in created:
        db.refresh(row)
    return created


def resolve_scale_level(db: Session, scale_code: str, score: int) -> dict[str, Any]:
    _validate_score_range(scale_code, score)
    latest_ver = (
        db.query(func.max(ScreeningScale.version))
        .filter(
            ScreeningScale.scale_code == scale_code,
            ScreeningScale.status == "published",
        )
        .scalar()
    )
    if not latest_ver:
        raise LookupError(f"Chưa có ngưỡng điểm được duyệt cho thang đo {scale_code}.")

    matched = (
        db.query(ScreeningScale)
        .filter(
            ScreeningScale.scale_code == scale_code,
            ScreeningScale.status == "published",
            ScreeningScale.version == latest_ver,
            ScreeningScale.min_score <= score,
            ScreeningScale.max_score >= score,
        )
        .first()
    )
    if not matched:
        raise LookupError(f"Chưa có ngưỡng điểm được duyệt cho thang đo {scale_code}.")
    return {
        "version_id": matched.id,
        "version": matched.version,
        "level_label": matched.level_label,
        "recommendation": matched.recommendation,
    }
