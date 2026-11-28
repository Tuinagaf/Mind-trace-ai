"""Read-only admin routes (A3): /api/v1/admin/me/roles and /api/v1/admin/audit-logs."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db, require_role
from app.core.responses import ok
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.user import User

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/me/roles")
def get_my_admin_roles(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Trả danh sách vai trò quản trị đang hiệu lực của chính người gọi (không lộ PII)."""
    rows = (
        db.query(UserRole)
        .filter(
            UserRole.user_id == current_user.id,
            UserRole.revoked_at.is_(None),
        )
        .order_by(UserRole.role.asc())
        .all()
    )
    items = [
        {
            "role": row.role,
            "granted_at": row.granted_at.isoformat() if row.granted_at else None,
        }
        for row in rows
    ]
    return ok(items)


@router.get("/audit-logs")
def list_admin_audit_logs(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Trả nhật ký kiểm toán quản trị (chỉ ops_admin, không chứa PII/email/tên)."""
    rows = (
        db.query(AdminAuditLog)
        .order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": row.id,
            "action": row.action,
            "target_user_id": row.target_user_id,
            "role": row.role,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "detail": row.detail,
        }
        for row in rows
    ]
    return ok(items)
