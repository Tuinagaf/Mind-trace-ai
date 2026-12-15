"""Service quản lý đồng ý (Consent v1 & v2) tách biệt theo từng mục cho người dùng."""

from __future__ import annotations

import re
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorCode
from app.models.base import utc_now
from app.models.privacy import ConsentHistory, ConsentSetting, ExpertConsent
from app.repositories.audit_repository import AuditRepository
from app.repositories.consent_repository import DEFAULT_POLICY_VERSION, ConsentRepository
from app.schemas.consents import (
    ConsentItemOut,
    ConsentsDataOut,
    ConsentSettingItemOut,
    ConsentsUpdateIn,
)

CONSENT_V2_VERSION = "2026-11-29"
STATIC_CONSENT_KEYS = (
    "personal_mood_view",
    "ai_deep_questions",
    "ai_proactive_checkin",
    "anonymous_analytics",
    "community_profile_public",
)
SHARE_WITH_EXPERT_PREFIX = "share_with_expert_"
_EXPERT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def validate_consent_key(key: str) -> str:
    clean = (key or "").strip()
    if clean in STATIC_CONSENT_KEYS or clean in ("ai_sharing", "analytics"):
        return clean
    if clean.startswith(SHARE_WITH_EXPERT_PREFIX):
        pro_id = clean[len(SHARE_WITH_EXPERT_PREFIX) :]
        if _EXPERT_ID_RE.match(pro_id):
            return clean
    raise AppException(
        status_code=422,
        code=ErrorCode.VALIDATION_ERROR,
        message="Khóa đồng ý không hợp lệ.",
    )


class ConsentService:
    @staticmethod
    def is_granted(db: Session, user_id: str, key: str) -> bool:
        """Kiểm tra trạng thái đồng ý hiện tại của một mục (mặc định False)."""
        if key.startswith(SHARE_WITH_EXPERT_PREFIX):
            pro_id = key[len(SHARE_WITH_EXPERT_PREFIX) :]
            active_ec = (
                db.query(ExpertConsent.id)
                .filter(
                    ExpertConsent.user_id == user_id,
                    ExpertConsent.professional_id == pro_id,
                    ExpertConsent.revoked_at.is_(None),
                )
                .first()
            )
            if active_ec is not None:
                return True

        row = (
            db.query(ConsentSetting)
            .filter(ConsentSetting.user_id == user_id, ConsentSetting.key == key)
            .first()
        )
        return bool(row.granted) if row is not None else False

    @staticmethod
    def ensure_personal_mood_enabled_on_use(db: Session, user_id: str) -> None:
        """Tự động bật personal_mood_view lần đầu khi người dùng dùng tính năng cảm xúc (không ghi đè nếu đã tắt)."""
        existing = (
            db.query(ConsentSetting.id)
            .filter(
                ConsentSetting.user_id == user_id,
                ConsentSetting.key == "personal_mood_view",
            )
            .first()
        )
        if existing is not None:
            return
        now = utc_now()
        db.add(
            ConsentSetting(
                user_id=user_id,
                key="personal_mood_view",
                granted=True,
                granted_at=now,
                revoked_at=None,
                version=CONSENT_V2_VERSION,
            )
        )
        db.add(
            ConsentHistory(
                user_id=user_id,
                key="personal_mood_view",
                granted=True,
                version=CONSENT_V2_VERSION,
                changed_at=now,
            )
        )
        db.commit()

    @staticmethod
    def get_setting_items(db: Session, user_id: str) -> List[ConsentSettingItemOut]:
        rows = db.query(ConsentSetting).filter(ConsentSetting.user_id == user_id).all()
        by_key: Dict[str, ConsentSetting] = {r.key: r for r in rows}

        # Tái dùng expert_consents đang hoạt động
        active_experts = (
            db.query(ExpertConsent)
            .filter(ExpertConsent.user_id == user_id, ExpertConsent.revoked_at.is_(None))
            .all()
        )
        expert_by_key: Dict[str, ExpertConsent] = {
            f"{SHARE_WITH_EXPERT_PREFIX}{ec.professional_id}": ec for ec in active_experts
        }

        items: List[ConsentSettingItemOut] = []
        seen = set()

        for k in STATIC_CONSENT_KEYS:
            seen.add(k)
            row = by_key.get(k)
            if row is not None:
                items.append(
                    ConsentSettingItemOut(
                        key=row.key,
                        granted=bool(row.granted),
                        granted_at=row.granted_at,
                        revoked_at=row.revoked_at,
                        version=row.version,
                    )
                )
            else:
                items.append(
                    ConsentSettingItemOut(
                        key=k,
                        granted=False,
                        granted_at=None,
                        revoked_at=None,
                        version=CONSENT_V2_VERSION,
                    )
                )

        # Thêm các mục share_with_expert_* từ consent_settings hoặc expert_consents
        extra_keys = sorted((set(by_key.keys()) | set(expert_by_key.keys())) - seen)
        for k in extra_keys:
            row = by_key.get(k)
            ec = expert_by_key.get(k)
            if row is not None:
                items.append(
                    ConsentSettingItemOut(
                        key=row.key,
                        granted=bool(row.granted or ec is not None),
                        granted_at=row.granted_at or (ec.granted_at if ec else None),
                        revoked_at=None if ec is not None else row.revoked_at,
                        version=row.version,
                    )
                )
            elif ec is not None:
                items.append(
                    ConsentSettingItemOut(
                        key=k,
                        granted=True,
                        granted_at=ec.granted_at,
                        revoked_at=None,
                        version=CONSENT_V2_VERSION,
                    )
                )

        return items

    @staticmethod
    def set_consent_key(
        db: Session,
        user_id: str,
        key: str,
        granted: bool,
        version: Optional[str] = None,
    ) -> ConsentSettingItemOut:
        clean_key = validate_consent_key(key)
        ver = (version or CONSENT_V2_VERSION).strip()[:32] or CONSENT_V2_VERSION
        now = utc_now()

        row = (
            db.query(ConsentSetting)
            .filter(ConsentSetting.user_id == user_id, ConsentSetting.key == clean_key)
            .first()
        )
        if row is None:
            row = ConsentSetting(
                user_id=user_id,
                key=clean_key,
                granted=bool(granted),
                granted_at=now if granted else None,
                revoked_at=None if granted else now,
                version=ver,
            )
            db.add(row)
        else:
            row.granted = bool(granted)
            row.version = ver
            if granted:
                row.granted_at = now
                row.revoked_at = None
            else:
                row.revoked_at = now

        # Ghi lịch sử thay đổi vào consent_history (không chứa nội dung, không ghi admin audit)
        db.add(
            ConsentHistory(
                user_id=user_id,
                key=clean_key,
                granted=bool(granted),
                version=ver,
                changed_at=now,
            )
        )

        # Đồng bộ ngược với expert_consents nếu là share_with_expert_<professional_id>
        if clean_key.startswith(SHARE_WITH_EXPERT_PREFIX):
            pro_id = clean_key[len(SHARE_WITH_EXPERT_PREFIX) :]
            active_ecs = (
                db.query(ExpertConsent)
                .filter(
                    ExpertConsent.user_id == user_id,
                    ExpertConsent.professional_id == pro_id,
                    ExpertConsent.revoked_at.is_(None),
                )
                .all()
            )
            if granted:
                if not active_ecs:
                    db.add(
                        ExpertConsent(
                            user_id=user_id,
                            professional_id=pro_id,
                            granted_at=now,
                        )
                    )
            else:
                for ec in active_ecs:
                    ec.revoked_at = now
                # Đồng bộ thu hồi cờ agreed_share trên mọi lịch hẹn để chuyên gia không còn thấy dữ liệu khách đã thu hồi
                from app.models.professional import Appointment

                db.query(Appointment).filter(
                    Appointment.user_id == user_id,
                    Appointment.professional_id == pro_id,
                    Appointment.agreed_share.is_(True),
                ).update({"agreed_share": False}, synchronize_session=False)

        # Đồng bộ với legacy user_consents khi thay đổi anonymous_analytics / analytics / ai_sharing / ai_deep_questions
        if clean_key in ("anonymous_analytics", "analytics"):
            ConsentRepository.upsert_consent(
                db=db,
                user_id=user_id,
                consent_type="analytics",
                accepted=bool(granted),
                policy_version=ver,
            )
        if clean_key in ("ai_sharing", "ai_deep_questions"):
            ConsentRepository.upsert_consent(
                db=db,
                user_id=user_id,
                consent_type="ai_sharing",
                accepted=bool(granted),
                policy_version=ver,
            )

        db.commit()
        db.refresh(row)
        return ConsentSettingItemOut(
            key=row.key,
            granted=bool(row.granted),
            granted_at=row.granted_at,
            revoked_at=row.revoked_at,
            version=row.version,
        )

    @staticmethod
    def get_consents(db: Session, user_id: str) -> ConsentsDataOut:
        consent_map = ConsentRepository.get_map_for_user(db, user_id)
        now = utc_now()

        def _build(consent_type: str, default_accepted: bool) -> ConsentItemOut:
            row = consent_map.get(consent_type)
            if row:
                return ConsentItemOut(
                    accepted=row.accepted,
                    policy_version=row.policy_version,
                    updated_at=row.updated_at or row.created_at or now,
                )
            return ConsentItemOut(
                accepted=default_accepted,
                policy_version=DEFAULT_POLICY_VERSION,
                updated_at=now,
            )

        return ConsentsDataOut(
            service=_build("service", True),
            analytics=_build("analytics", False),
            ai_sharing=_build("ai_sharing", False),
            items=ConsentService.get_setting_items(db, user_id),
        )

    @staticmethod
    def update_consents(db: Session, user_id: str, payload: ConsentsUpdateIn) -> ConsentsDataOut:
        changed = {}
        if payload.analytics is not None:
            policy_ver = payload.analytics.policy_version or DEFAULT_POLICY_VERSION
            ConsentRepository.upsert_consent(
                db=db,
                user_id=user_id,
                consent_type="analytics",
                accepted=payload.analytics.accepted,
                policy_version=policy_ver,
            )
            changed["analytics"] = payload.analytics.accepted

        if payload.ai_sharing is not None:
            policy_ver = payload.ai_sharing.policy_version or DEFAULT_POLICY_VERSION
            ConsentRepository.upsert_consent(
                db=db,
                user_id=user_id,
                consent_type="ai_sharing",
                accepted=payload.ai_sharing.accepted,
                policy_version=policy_ver,
            )
            changed["ai_sharing"] = payload.ai_sharing.accepted

        # Ghi audit log đồng bộ trong cùng transaction (RULE mục 6.4.6), không chứa dữ liệu cá nhân
        AuditRepository.record(
            db=db,
            user_id=user_id,
            action="consent_updated",
            resource="user_consents",
            metadata={"changed": changed},
        )
        db.commit()
        return ConsentService.get_consents(db, user_id)
