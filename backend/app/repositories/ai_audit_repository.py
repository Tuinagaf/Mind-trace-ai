"""Repository ghi ai_gateway_audit với user_id_hash (HMAC-SHA256) và allowlist."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from typing import Optional, Sequence

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.system import (
    ALLOWED_DETECTED_TYPES,
    ALLOWED_SENT_FIELDS,
    AIGatewayAudit,
)

AUDIT_RETENTION_DAYS = 365
_DEV_AUDIT_HASH_FALLBACK = "dev-audit-hash-key-not-for-production"


def compute_user_id_hash(user_id: Optional[str]) -> Optional[str]:
    if not user_id:
        return None
    key = (settings.AUDIT_HASH_KEY or "").strip()
    if not key:
        if (settings.ENV or "").strip().lower() == "production":
            raise RuntimeError("ENV=production bắt buộc phải cấu hình AUDIT_HASH_KEY.")
        key = _DEV_AUDIT_HASH_FALLBACK
    return hmac.new(key.encode("utf-8"), user_id.encode("utf-8"), hashlib.sha256).hexdigest()


class AIAuditRepository:
    @staticmethod
    def record_audit(
        db: Session,
        *,
        request_id: Optional[str],
        user_id: Optional[str],
        task_type: str,
        provider: str,
        status: str,
        detected_types: Optional[Sequence[str]] = None,
        sent_fields: Optional[Sequence[str]] = None,
    ) -> AIGatewayAudit:
        det_list = [str(x).strip() for x in (detected_types or []) if str(x).strip()]
        invalid_det = [x for x in det_list if x not in ALLOWED_DETECTED_TYPES]
        if invalid_det:
            raise ValueError(f"detected_types chứa giá trị ngoài danh sách cho phép: {invalid_det}")

        fields_list = [str(x).strip() for x in (sent_fields or []) if str(x).strip()]
        invalid_fields = [x for x in fields_list if x not in ALLOWED_SENT_FIELDS]
        if invalid_fields:
            raise ValueError(f"sent_fields chứa giá trị ngoài danh sách cho phép: {invalid_fields}")

        now_utc = datetime.now(timezone.utc)
        row = AIGatewayAudit(
            created_at=now_utc,
            request_id=request_id,
            user_id_hash=compute_user_id_hash(user_id),
            task_type=task_type,
            provider=provider,
            status=status,
            detected_types=json.dumps(det_list) if det_list else None,
            sent_fields=json.dumps(fields_list) if fields_list else None,
            retention_until=now_utc + timedelta(days=AUDIT_RETENTION_DAYS),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return row
