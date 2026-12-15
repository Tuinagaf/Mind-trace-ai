from typing import Generator, List, Optional
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from jose import jwt
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.exceptions import AppException, ErrorCode
from app.models.user import User

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"{settings.API_V1_STR}/auth/login",
    auto_error=False,
)


def get_db() -> Generator:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def get_token_from_request(
    request: Request,
    bearer_token: Optional[str] = Depends(oauth2_scheme),
) -> Optional[str]:
    if bearer_token:
        return bearer_token
    cookie_token = request.cookies.get("access_token")
    if cookie_token:
        if cookie_token.startswith("Bearer "):
            return cookie_token[7:]
        return cookie_token
    return None


def get_current_user(
    token: Optional[str] = Depends(get_token_from_request),
    db: Session = Depends(get_db),
) -> User:
    """Xác thực người dùng từ JWT.

    Tuân thủ RULE mục 6.4.1: tuyệt đối không fallback về tài khoản demo khi thiếu token.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Không thể xác thực thông tin tài khoản. Vui lòng đăng nhập lại.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not token:
        raise credentials_exception

    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id: Optional[str] = payload.get("sub")
        session_family_id: Optional[str] = payload.get("sid")
        if user_id is None:
            raise credentials_exception
    except Exception:
        raise credentials_exception

    user = (
        db.query(User)
        .options(joinedload(User.profile), joinedload(User.identity_vault))
        .filter(User.id == user_id, User.is_active == True)  # noqa: E712
        .first()
    )
    if user is None:
        raise credentials_exception

    # Nếu JWT mang `sid` (session_family_id), chặn ngay khi toàn bộ phiên của family đó đã bị thu hồi
    if session_family_id:
        from app.models.user import RefreshToken

        family_rows = (
            db.query(RefreshToken.is_revoked)
            .filter(
                RefreshToken.user_id == user.id,
                RefreshToken.family_id == session_family_id,
            )
            .all()
        )
        if family_rows and all(bool(r[0]) for r in family_rows):
            raise credentials_exception
    try:
        from app.services.presence_service import touch_user

        touch_user(user.id)
    except Exception:
        pass
    return user


def require_role(*roles):
    """Dependency kiểm tra quyền người dùng.

    Hỗ trợ cả dạng cũ `require_role(["professional"])` và dạng mới `require_role("ops_admin")`
    hoặc `require_role("moderator", "content_editor")` (kiểm qua bảng `user_roles`).
    """
    normalized: List[str] = []
    for r in roles:
        if isinstance(r, (list, tuple, set, frozenset)):
            normalized.extend(r)
        else:
            normalized.append(r)

    def role_checker(
        current_user: User = Depends(get_current_user),
        db: Session = Depends(get_db),
    ) -> User:
        from app.core.roles import ROLES as ADMIN_ROLES
        from app.services.role_service import has_role

        for role in normalized:
            if role in ADMIN_ROLES:
                if has_role(db, current_user.id, role):
                    return current_user
            elif current_user.role == role:
                return current_user

        raise AppException(
            status_code=status.HTTP_403_FORBIDDEN,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không có quyền thực hiện thao tác này.",
        )

    return role_checker
