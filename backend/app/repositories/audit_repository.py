"""Repository ghi audit log đồng bộ trong cùng transaction (RULE mục 2.4 & 6.4.6).

Tuyệt đối không lưu nội dung nhật ký, tin nhắn hay định danh trực tiếp trong `details_json`.
"""

import json
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.models.system import AuditLog


class AuditRepository:
    @staticmethod
    def record(
        db: Session,
        user_id: Optional[str],
        action: str,
        resource: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> AuditLog:
        entry = AuditLog(
            user_id=user_id,
            action=action,
            resource=resource,
            details_json=json.dumps(metadata, ensure_ascii=False) if metadata else None,
        )
        db.add(entry)
        return entry
