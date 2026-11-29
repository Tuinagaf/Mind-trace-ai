"""Service ghi sự kiện hoạt động ẩn danh (HMAC) và tính traffic / retention với small-cell suppression."""

from __future__ import annotations

import hashlib
import hmac
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from typing import Dict, List, Optional, Set, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode
from app.models.admin_role import ActivityEvent
from app.models.privacy import ConsentSetting
from app.models.user import User
from app.services.consent_service import ConsentService

SMALL_CELL_THRESHOLD = 10
MAX_TRAFFIC_DAYS = 366
MAX_RETENTION_COHORTS = 30
VALID_GRANULARITIES = frozenset({"day", "week", "month"})


def compute_activity_user_hash(user_id: str) -> Optional[str]:
    """Tính HMAC-SHA256 của user_id bằng khóa server; trả None nếu thiếu khóa (không lưu thô)."""
    raw_key = (settings.ANALYTICS_SECRET or settings.COMMUNITY_HMAC_KEY or "").strip()
    if not raw_key:
        return None
    return hmac.new(raw_key.encode("utf-8"), user_id.encode("utf-8"), hashlib.sha256).hexdigest()


def count_consented_analytics_users(db: Session) -> int:
    """Đếm số người dùng hiện đang đồng ý mục anonymous_analytics."""
    return int(
        db.query(ConsentSetting.id)
        .filter(
            ConsentSetting.key == "anonymous_analytics",
            ConsentSetting.granted.is_(True),
        )
        .count()
    )


def record_app_open(db: Session, user_id: str, day: Optional[date] = None) -> bool:
    """Ghi một sự kiện app_open ẩn danh nếu người dùng đã bật anonymous_analytics (idempotent theo UNIQUE)."""
    if not ConsentService.is_granted(db, user_id, "anonymous_analytics"):
        return False

    u_hash = compute_activity_user_hash(user_id)
    if not u_hash:
        return False

    target_day = day or datetime.now(timezone.utc).date()
    existing = (
        db.query(ActivityEvent.id)
        .filter(
            ActivityEvent.user_id_hash == u_hash,
            ActivityEvent.day == target_day,
            ActivityEvent.kind == "app_open",
        )
        .first()
    )
    if existing is not None:
        return False

    try:
        with db.begin_nested():
            db.add(
                ActivityEvent(
                    user_id_hash=u_hash,
                    day=target_day,
                    kind="app_open",
                    created_at=datetime.now(timezone.utc),
                )
            )
            db.flush()
        db.commit()
        return True
    except IntegrityError:
        return False


def _period_start_for(day: date, granularity: str) -> date:
    if granularity == "day":
        return day
    if granularity == "week":
        return day - timedelta(days=day.weekday())
    return day.replace(day=1)


def get_traffic_stats(
    db: Session,
    *,
    from_date: Optional[date],
    to_date: Optional[date],
    granularity: str = "day",
) -> List[dict]:
    if granularity not in VALID_GRANULARITIES:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="granularity chỉ chấp nhận 'day', 'week' hoặc 'month'.",
        )

    today_utc = datetime.now(timezone.utc).date()
    end_d = to_date or today_utc
    start_d = from_date or (end_d - timedelta(days=29))

    if start_d > end_d:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.",
        )
    span_days = (end_d - start_d).days + 1
    if span_days > MAX_TRAFFIC_DAYS:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message=f"Khoảng thời gian tối đa là {MAX_TRAFFIC_DAYS} ngày.",
        )

    rows = (
        db.query(ActivityEvent.day, ActivityEvent.user_id_hash)
        .filter(
            ActivityEvent.kind == "app_open",
            ActivityEvent.day >= start_d,
            ActivityEvent.day <= end_d,
        )
        .all()
    )

    users_by_period: Dict[date, Set[str]] = defaultdict(set)
    opens_by_period: Dict[date, int] = defaultdict(int)
    for ev_day, u_hash in rows:
        p_start = _period_start_for(ev_day, granularity)
        users_by_period[p_start].add(u_hash)
        opens_by_period[p_start] += 1

    consented_n = count_consented_analytics_users(db)
    return [
        {
            "period_start": p_start.isoformat(),
            "active_users": len(users_by_period[p_start]),
            "app_opens": opens_by_period[p_start],
            "consented_n": consented_n,
        }
        for p_start in sorted(opens_by_period.keys())
    ]


def _to_utc_date(dt: Optional[datetime]) -> Optional[date]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.date()
    return dt.astimezone(timezone.utc).date()


def get_retention_stats(db: Session) -> dict:
    """Tính D1/D7/D30 retention theo cohort ngày đăng ký (30 ngày cohort gần nhất có người dùng).

    - Cohort < 10 người: suppressed=true, cohort_size=null, d1/d7/d30_rate=null.
    - Tổng toàn hệ thống (overall): không che.
    """
    users = db.query(User.id, User.created_at).all()
    cohorts_map: Dict[date, List[str]] = defaultdict(list)
    for uid, created_at in users:
        c_day = _to_utc_date(created_at)
        if c_day is None:
            continue
        u_hash = compute_activity_user_hash(uid)
        if u_hash:
            cohorts_map[c_day].append(u_hash)

    consented_n = count_consented_analytics_users(db)
    recent_days = sorted(cohorts_map.keys(), reverse=True)[:MAX_RETENTION_COHORTS]
    if not recent_days:
        return {
            "consented_n": consented_n,
            "overall": {
                "total_users": 0,
                "consented_n": consented_n,
                "d1_rate": 0.0,
                "d7_rate": 0.0,
                "d30_rate": 0.0,
            },
            "cohorts": [],
        }

    min_day = min(recent_days) + timedelta(days=1)
    max_day = max(recent_days) + timedelta(days=30)
    ev_rows = (
        db.query(ActivityEvent.user_id_hash, ActivityEvent.day)
        .filter(
            ActivityEvent.kind == "app_open",
            ActivityEvent.day >= min_day,
            ActivityEvent.day <= max_day,
        )
        .all()
    )
    activity_set: Set[Tuple[str, date]] = {(h, d) for h, d in ev_rows}

    total_users = 0
    total_d1 = 0
    total_d7 = 0
    total_d30 = 0
    cohorts_out: List[dict] = []

    for c_day in sorted(recent_days):
        hashes = cohorts_map[c_day]
        n = len(hashes)
        d1_day = c_day + timedelta(days=1)
        d7_day = c_day + timedelta(days=7)
        d30_day = c_day + timedelta(days=30)

        c_d1 = sum(1 for h in hashes if (h, d1_day) in activity_set)
        c_d7 = sum(1 for h in hashes if (h, d7_day) in activity_set)
        c_d30 = sum(1 for h in hashes if (h, d30_day) in activity_set)

        total_users += n
        total_d1 += c_d1
        total_d7 += c_d7
        total_d30 += c_d30

        if n < SMALL_CELL_THRESHOLD:
            cohorts_out.append(
                {
                    "cohort_day": c_day.isoformat(),
                    "cohort_size": None,
                    "suppressed": True,
                    "d1_rate": None,
                    "d7_rate": None,
                    "d30_rate": None,
                }
            )
        else:
            cohorts_out.append(
                {
                    "cohort_day": c_day.isoformat(),
                    "cohort_size": n,
                    "suppressed": False,
                    "d1_rate": round(c_d1 / n, 4),
                    "d7_rate": round(c_d7 / n, 4),
                    "d30_rate": round(c_d30 / n, 4),
                }
            )

    return {
        "consented_n": consented_n,
        "overall": {
            "total_users": total_users,
            "consented_n": consented_n,
            "d1_rate": round(total_d1 / total_users, 4) if total_users > 0 else 0.0,
            "d7_rate": round(total_d7 / total_users, 4) if total_users > 0 else 0.0,
            "d30_rate": round(total_d30 / total_users, 4) if total_users > 0 else 0.0,
        },
        "cohorts": cohorts_out,
    }
