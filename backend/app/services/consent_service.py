"""Service quản lý đồng ý (Consent) tách biệt cho người dùng (RULE mục 2.8 & Contract mục 4)."""

from sqlalchemy.orm import Session

from app.models.base import utc_now
from app.repositories.audit_repository import AuditRepository
from app.repositories.consent_repository import DEFAULT_POLICY_VERSION, ConsentRepository
from app.schemas.consents import ConsentItemOut, ConsentsDataOut, ConsentsUpdateIn


class ConsentService:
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
