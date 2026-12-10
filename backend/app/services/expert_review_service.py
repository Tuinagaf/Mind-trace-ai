"""Verified consultation session review service with 6-layer anti-bombing & anti-self-spam protection.

Security & Integrity Guarantees:
1. Verified Completed Session Only: only the client of a `completed` appointment can review.
2. Self-Review Block: an expert can never review their own professional profile.
3. 1 Effective Review per Unique Client-Expert Pair: DB `UNIQUE(user_id, professional_id)` prevents
   a single account from stacking multiple 1-star (review bombing) or 5-star (self-farming) ratings.
   Completing a subsequent session updates the existing single review instead of multiplying count.
4. Per-User 24h Velocity Cooldown: max 3 new reviews per user in any rolling 24h window.
5. Burst & Fresh-Account Sockpuppet Shield: sudden bursts (>= 5 reviews/hour on one expert) or
   fresh-account clusters (>= 3 reviews in 24h from accounts created < 24h ago) are flagged
   (`moderation_status="flagged"`), excluded from live ratings, and trigger an Admin alert.
6. Bayesian Weighted Score: `((C * m) + sum_ratings) / (C + n)` ensures a single 5-star rating
   cannot outrank an established expert with many verified high ratings.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session, joinedload

from app.core.encryption import decrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.professional import Appointment, ExpertReview, Professional
from app.models.user import User
from app.services.notification_service import (
    create_notification_from_template,
    notify_users_with_roles,
)

MAX_NEW_REVIEWS_PER_USER_24H = 3
BURST_WINDOW_HOURS = 1
BURST_MAX_REVIEWS_PER_EXPERT = 5
FRESH_ACCOUNT_MAX_AGE_HOURS = 24
FRESH_ACCOUNT_CLUSTER_THRESHOLD = 3
BAYESIAN_PRIOR_WEIGHT = 3.0
BAYESIAN_PRIOR_MEAN = 4.2


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def compute_bayesian_rating(avg_rating: float, count: int) -> float:
    if count <= 0:
        return 0.0
    total = float(avg_rating) * int(count)
    return round((BAYESIAN_PRIOR_WEIGHT * BAYESIAN_PRIOR_MEAN + total) / (BAYESIAN_PRIOR_WEIGHT + count), 3)


def _display_reviewer_name(user: Optional[User], is_anonymous: bool) -> str:
    if is_anonymous or not user:
        return "Khách hàng ẩn danh (Đã xác thực buổi tham vấn)"
    if user.identity_vault and user.identity_vault.full_name_encrypted:
        plain = decrypt_field(user.identity_vault.full_name_encrypted)
        if plain and plain.strip():
            parts = plain.strip().split()
            if len(parts) >= 2:
                return f"{parts[0]} {parts[-1][0]}."
            return f"{parts[0][0]}***"
    return "Khách hàng đã xác thực"


def _serialize_review_item(row: ExpertReview, *, include_user_fields: bool = False) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "id": row.id,
        "appointment_id": row.appointment_id,
        "professional_id": row.professional_id,
        "rating": int(row.rating),
        "comment": row.comment or "",
        "is_anonymous": bool(row.is_anonymous),
        "is_verified_session": bool(row.is_verified_session),
        "moderation_status": row.moderation_status,
        "reviewer_display": _display_reviewer_name(getattr(row, "user", None), bool(row.is_anonymous)),
        "created_at": _to_utc(row.created_at).isoformat() if row.created_at else None,
        "updated_at": _to_utc(row.updated_at).isoformat() if row.updated_at else None,
    }
    if include_user_fields and row.flag_reason:
        data["flag_reason"] = row.flag_reason
    return data


class ExpertReviewService:
    @staticmethod
    def recalculate_professional_rating(db: Session, professional_id: str) -> Dict[str, Any]:
        published_rows = (
            db.query(ExpertReview.rating)
            .filter(
                ExpertReview.professional_id == professional_id,
                ExpertReview.moderation_status == "published",
            )
            .all()
        )
        ratings = [int(r[0]) for r in published_rows if r[0] is not None]
        count = len(ratings)
        avg = round(sum(ratings) / count, 2) if count > 0 else 0.0
        bayes = compute_bayesian_rating(avg, count)

        pro = db.query(Professional).filter(Professional.id == professional_id).first()
        if pro is not None:
            pro.rating = avg
            pro.reviews_count = count

        breakdown = {str(star): 0 for star in range(5, 0, -1)}
        for r in ratings:
            key = str(max(1, min(5, r)))
            breakdown[key] += 1

        return {
            "average_rating": avg,
            "reviews_count": count,
            "bayesian_rating": bayes,
            "rating_breakdown": breakdown,
        }

    @staticmethod
    def submit_review(
        db: Session,
        current_user: User,
        appointment_id: str,
        *,
        rating: int,
        comment: Optional[str] = None,
        is_anonymous: bool = False,
    ) -> Dict[str, Any]:
        if rating < 1 or rating > 5:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Số sao đánh giá phải nằm trong khoảng từ 1 đến 5.",
            )

        clean_comment = (comment or "").strip()
        if len(clean_comment) > 1000:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Nội dung đánh giá tối đa 1000 ký tự.",
            )

        apt = (
            db.query(Appointment)
            .options(joinedload(Appointment.professional))
            .filter(Appointment.id == appointment_id, Appointment.user_id == current_user.id)
            .first()
        )
        if not apt or not apt.professional:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn hợp lệ của bạn.",
            )

        pro = apt.professional
        # Layer 2: Self-review block
        if pro.user_id == current_user.id:
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Chuyên gia không thể tự đánh giá hồ sơ của chính mình.",
            )

        # Layer 1: Verified completed session only
        if apt.status != "completed":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể đánh giá sau khi buổi tham vấn đã hoàn tất (completed).",
            )

        now = datetime.now(timezone.utc)
        existing_pair_review = (
            db.query(ExpertReview)
            .filter(
                ExpertReview.user_id == current_user.id,
                ExpertReview.professional_id == pro.id,
            )
            .first()
        )

        # Layer 3: Unique client-expert pair (update existing single review instead of stacking!)
        if existing_pair_review is not None:
            existing_pair_review.appointment_id = apt.id
            existing_pair_review.rating = int(rating)
            existing_pair_review.comment = clean_comment or None
            existing_pair_review.is_anonymous = bool(is_anonymous)
            existing_pair_review.updated_at = now
            db.flush()
            stats = ExpertReviewService.recalculate_professional_rating(db, pro.id)
            db.commit()
            db.refresh(existing_pair_review)
            return {
                "review": _serialize_review_item(existing_pair_review, include_user_fields=True),
                "updated_existing": True,
                "expert_rating_stats": stats,
            }

        # Layer 4: Rolling 24h per-user velocity cap (blocks rapid cross-expert review bombing)
        since_24h = now - timedelta(hours=24)
        recent_user_reviews = (
            db.query(ExpertReview)
            .filter(
                ExpertReview.user_id == current_user.id,
                ExpertReview.created_at >= since_24h,
            )
            .count()
        )
        if recent_user_reviews >= MAX_NEW_REVIEWS_PER_USER_24H:
            raise AppException(
                status_code=429,
                code=ErrorCode.RATE_LIMIT_EXCEEDED,
                message="Bạn đã gửi quá nhiều đánh giá trong 24 giờ qua. Vui lòng thử lại sau để đảm bảo công bằng hệ thống.",
            )

        # Layer 5: Burst & fresh-account sockpuppet anomaly shield
        moderation_status = "published"
        flag_reason: Optional[str] = None

        since_1h = now - timedelta(hours=BURST_WINDOW_HOURS)
        expert_reviews_1h = (
            db.query(ExpertReview)
            .filter(
                ExpertReview.professional_id == pro.id,
                ExpertReview.created_at >= since_1h,
            )
            .count()
        )
        if expert_reviews_1h >= BURST_MAX_REVIEWS_PER_EXPERT:
            moderation_status = "flagged"
            flag_reason = "burst_velocity_anomaly"

        if moderation_status == "published":
            user_created = _to_utc(current_user.created_at)
            is_fresh_account = user_created is not None and (now - user_created) < timedelta(
                hours=FRESH_ACCOUNT_MAX_AGE_HOURS
            )
            if is_fresh_account:
                recent_expert_rows = (
                    db.query(ExpertReview)
                    .options(joinedload(ExpertReview.user))
                    .filter(
                        ExpertReview.professional_id == pro.id,
                        ExpertReview.created_at >= since_24h,
                    )
                    .all()
                )
                fresh_peers = 0
                for peer in recent_expert_rows:
                    peer_created = _to_utc(peer.user.created_at) if peer.user else None
                    if peer_created is not None and (now - peer_created) < timedelta(
                        hours=FRESH_ACCOUNT_MAX_AGE_HOURS
                    ):
                        fresh_peers += 1
                if fresh_peers + 1 >= FRESH_ACCOUNT_CLUSTER_THRESHOLD:
                    moderation_status = "flagged"
                    flag_reason = "fresh_account_cluster_anomaly"

        review = ExpertReview(
            appointment_id=apt.id,
            professional_id=pro.id,
            user_id=current_user.id,
            rating=int(rating),
            comment=clean_comment or None,
            is_anonymous=bool(is_anonymous),
            is_verified_session=True,
            moderation_status=moderation_status,
            flag_reason=flag_reason,
            created_at=now,
            updated_at=now,
        )
        db.add(review)
        db.flush()

        stats = ExpertReviewService.recalculate_professional_rating(db, pro.id)

        if moderation_status == "flagged":
            notify_users_with_roles(
                db,
                roles=("ops_admin", "moderator"),
                template_key="expert_review_anomaly_alert",
            )
        else:
            create_notification_from_template(
                db,
                user_id=pro.user_id,
                template_key="expert_review_received",
            )

        db.commit()
        db.refresh(review)
        return {
            "review": _serialize_review_item(review, include_user_fields=True),
            "updated_existing": False,
            "expert_rating_stats": stats,
        }

    @staticmethod
    def list_expert_reviews(
        db: Session,
        professional_id: str,
        *,
        limit: int = 20,
        offset: int = 0,
    ) -> Dict[str, Any]:
        pro = (
            db.query(Professional)
            .filter(Professional.id == professional_id, Professional.is_verified.is_(True))
            .first()
        )
        if not pro:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hồ sơ chuyên gia đã xác minh.",
            )

        all_published = (
            db.query(ExpertReview.rating)
            .filter(
                ExpertReview.professional_id == pro.id,
                ExpertReview.moderation_status == "published",
            )
            .all()
        )
        ratings = [int(r[0]) for r in all_published if r[0] is not None]
        count = len(ratings)
        avg = round(sum(ratings) / count, 2) if count > 0 else 0.0
        breakdown = {str(star): 0 for star in range(5, 0, -1)}
        for r in ratings:
            breakdown[str(max(1, min(5, r)))] += 1

        rows = (
            db.query(ExpertReview)
            .options(joinedload(ExpertReview.user).joinedload(User.identity_vault))
            .filter(
                ExpertReview.professional_id == pro.id,
                ExpertReview.moderation_status == "published",
            )
            .order_by(ExpertReview.created_at.desc(), ExpertReview.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )

        return {
            "professional_id": pro.id,
            "average_rating": avg,
            "reviews_count": count,
            "bayesian_rating": compute_bayesian_rating(avg, count),
            "rating_breakdown": breakdown,
            "items": [_serialize_review_item(r) for r in rows],
        }

    @staticmethod
    def get_user_reviews_by_pro(db: Session, user_id: str, pro_ids: List[str]) -> Dict[str, Dict[str, Any]]:
        if not pro_ids:
            return {}
        rows = (
            db.query(ExpertReview)
            .filter(
                ExpertReview.user_id == user_id,
                ExpertReview.professional_id.in_(pro_ids),
            )
            .all()
        )
        return {
            r.professional_id: _serialize_review_item(r, include_user_fields=True)
            for r in rows
        }
