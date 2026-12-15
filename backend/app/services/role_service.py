"""Pure service layer for admin roles (`user_roles`) and audit logging (`admin_audit_logs`)."""

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorCode
from app.core.roles import validate_role
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.base import utc_now
from app.models.user import User

ALLOWED_AUDIT_DETAIL_KEYS: frozenset[str] = frozenset({"source", "role", "decision", "reason", "target_id"})


def validate_audit_detail(detail: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure audit log detail only contains whitelisted keys (no raw PII)."""
    unknown = set(detail.keys()) - ALLOWED_AUDIT_DETAIL_KEYS
    if unknown:
        raise ValueError(f"Audit detail contains disallowed keys: {sorted(unknown)}")
    cleaned: Dict[str, Any] = {}
    for k, v in detail.items():
        if k == "reason" and isinstance(v, str):
            cleaned[k] = v.strip()[:300]
        else:
            cleaned[k] = v
    return cleaned


def _ensure_user_exists(db: Session, user_id: str) -> User:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy người dùng mục tiêu.",
        )
    return user


def grant_role(
    db: Session,
    actor: Optional[str],
    user_id: str,
    role: str,
) -> UserRole:
    """Grant an admin role to `user_id` and record an audit log in the same transaction.

    - Rejects roles outside `ROLES`.
    - Rejects self-grant when `actor` is provided and equals `user_id`.
    - Rejects non-existent target user (404).
    - Preserves revoked history rows; if already active, returns existing active row.
    """
    validated_role = validate_role(role)
    if actor is not None and actor == user_id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự cấp vai trò cho chính mình.",
        )
    _ensure_user_exists(db, user_id)

    active = (
        db.query(UserRole)
        .filter(
            UserRole.user_id == user_id,
            UserRole.role == validated_role,
            UserRole.revoked_at.is_(None),
        )
        .first()
    )
    if active:
        return active

    record = UserRole(
        user_id=user_id,
        role=validated_role,
        granted_by=actor,
        granted_at=utc_now(),
        revoked_at=None,
    )
    db.add(record)
    db.add(
        AdminAuditLog(
            actor_user_id=actor,
            action="grant_role",
            target_user_id=user_id,
            role=validated_role,
            detail=validate_audit_detail(
                {"source": "cli" if actor is None else "service", "role": validated_role}
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(record)
    return record


def revoke_role(
    db: Session,
    actor: Optional[str],
    user_id: str,
    role: str,
) -> Optional[UserRole]:
    """Revoke an active admin role from `user_id` and record an audit log in the same transaction."""
    validated_role = validate_role(role)
    _ensure_user_exists(db, user_id)

    active = (
        db.query(UserRole)
        .filter(
            UserRole.user_id == user_id,
            UserRole.role == validated_role,
            UserRole.revoked_at.is_(None),
        )
        .first()
    )
    if not active:
        return None

    active.revoked_at = utc_now()
    db.add(
        AdminAuditLog(
            actor_user_id=actor,
            action="revoke_role",
            target_user_id=user_id,
            role=validated_role,
            detail=validate_audit_detail(
                {"source": "cli" if actor is None else "service", "role": validated_role}
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(active)
    return active


def list_roles(db: Session, user_id: str) -> List[str]:
    """Return sorted list of active (non-revoked) roles for `user_id`."""
    rows = (
        db.query(UserRole.role)
        .filter(
            UserRole.user_id == user_id,
            UserRole.revoked_at.is_(None),
        )
        .order_by(UserRole.role.asc())
        .all()
    )
    return [r[0] for r in rows]


def has_role(db: Session, user_id: str, role: str) -> bool:
    """Check whether `user_id` currently holds an active `role`."""
    validated_role = validate_role(role)
    exists = (
        db.query(UserRole.id)
        .filter(
            UserRole.user_id == user_id,
            UserRole.role == validated_role,
            UserRole.revoked_at.is_(None),
        )
        .first()
    )
    return exists is not None
