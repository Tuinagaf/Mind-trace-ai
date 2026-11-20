from typing import Dict, List

from sqlalchemy.orm import Session

from app.models.base import utc_now
from app.models.privacy import UserConsent

DEFAULT_POLICY_VERSION = "2026-11-01"
CONSENT_TYPES = ("service", "analytics", "ai_sharing")


class ConsentRepository:
    @staticmethod
    def list_for_user(db: Session, user_id: str) -> List[UserConsent]:
        return (
            db.query(UserConsent)
            .filter(UserConsent.user_id == user_id)
            .all()
        )

    @staticmethod
    def upsert_consent(
        db: Session,
        user_id: str,
        consent_type: str,
        accepted: bool,
        policy_version: str = DEFAULT_POLICY_VERSION,
    ) -> UserConsent:
        existing = (
            db.query(UserConsent)
            .filter(
                UserConsent.user_id == user_id,
                UserConsent.consent_type == consent_type,
            )
            .first()
        )
        now = utc_now()
        if existing:
            existing.accepted = accepted
            existing.policy_version = policy_version
            existing.updated_at = now
            return existing

        item = UserConsent(
            user_id=user_id,
            consent_type=consent_type,
            accepted=accepted,
            policy_version=policy_version,
            created_at=now,
            updated_at=now,
        )
        db.add(item)
        return item

    @staticmethod
    def get_map_for_user(db: Session, user_id: str) -> Dict[str, UserConsent]:
        rows = ConsentRepository.list_for_user(db, user_id)
        return {row.consent_type: row for row in rows}
