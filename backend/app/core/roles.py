"""Admin role constants and validation helpers (A1 foundation)."""

from app.core.exceptions import AppException, ErrorCode

ROLES: frozenset[str] = frozenset(
    {
        "moderator",
        "content_editor",
        "expert_reviewer",
        "ops_admin",
    }
)


def validate_role(role: str) -> str:
    """Validate that `role` belongs to the approved ROLES set."""
    if not isinstance(role, str) or role not in ROLES:
        raise AppException(
            status_code=400,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vai trò không nằm trong danh sách cho phép.",
        )
    return role
