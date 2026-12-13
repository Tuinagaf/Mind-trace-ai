from fastapi import APIRouter, Body, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session
from typing import Optional

from app.core.config import settings
from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.rate_limit import get_client_ip, get_rate_limiter, raise_rate_limit_exceeded
from app.core.security import (
    generate_csrf_token,
    get_password_hash,
    verify_password,
)
from app.models.user import RefreshToken, User
from app.repositories.consent_repository import ConsentRepository
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.repositories.user_repository import UserRepository
from app.schemas.schemas import (
    LogoutRequest,
    RefreshRequest,
    RefreshResponse,
    Token,
    UserCreate,
    UserLogin,
    UserOut,
)
from app.services.activity_service import record_app_open
from app.services.auth_service import AuthService
from app.services.notification_service import create_notification_from_template

def rate_limit_auth_ip(request: Request) -> None:
    ip = get_client_ip(request)
    path = request.url.path
    prefix = f"{settings.API_V1_STR}/auth"
    strict_paths = {
        f"{prefix}/login",
        f"{prefix}/register",
        f"{prefix}/change-password",
        f"{prefix}/account",
    }
    if path in strict_paths:
        allowed, retry_after = get_rate_limiter().check(f"rl:auth:{ip}", limit=10, window_seconds=60)
    else:
        allowed, retry_after = get_rate_limiter().check(f"rl:auth_sessions:{ip}", limit=60, window_seconds=60)
    if not allowed:
        raise_rate_limit_exceeded(retry_after)


router = APIRouter(prefix="/auth", tags=["Authentication"], dependencies=[Depends(rate_limit_auth_ip)])

MOBILE_PLATFORMS = {"ios", "android"}


def _get_platform(request: Request) -> str:
    raw = (request.headers.get("X-Client-Platform") or "web").strip().lower()
    return raw if raw in MOBILE_PLATFORMS else "web"


def _set_web_auth_cookies(response: Response, refresh_token: str) -> None:
    is_prod = settings.ENV == "production"
    max_age = settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        secure=is_prod,
        samesite="lax",
        path="/api/v1/auth",
        max_age=max_age,
    )
    response.set_cookie(
        key="session_hint",
        value="1",
        httponly=False,
        secure=is_prod,
        samesite="lax",
        path="/",
        max_age=max_age,
    )
    response.set_cookie(
        key="csrf_token",
        value=generate_csrf_token(),
        httponly=False,
        secure=is_prod,
        samesite="lax",
        path="/",
        max_age=max_age,
    )


def _clear_web_auth_cookies(response: Response) -> None:
    is_prod = settings.ENV == "production"
    response.delete_cookie(key="refresh_token", path="/api/v1/auth", samesite="lax", secure=is_prod)
    response.delete_cookie(key="session_hint", path="/", samesite="lax", secure=is_prod)
    response.delete_cookie(key="csrf_token", path="/", samesite="lax", secure=is_prod)


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(user_in: UserCreate, db: Session = Depends(get_db)):
    existing = UserRepository.find_by_email(db, user_in.email)
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email này đã được đăng ký trên hệ thống.",
        )

    normalized_email = user_in.email.strip().lower()
    new_user = UserRepository.create_user(
        db=db,
        email=normalized_email,
        hashed_password=get_password_hash(user_in.password),
        full_name=user_in.full_name,
    )
    ConsentRepository.upsert_consent(db, new_user.id, "service", True)
    ConsentRepository.upsert_consent(db, new_user.id, "analytics", False)
    ConsentRepository.upsert_consent(db, new_user.id, "ai_sharing", False)

    db.commit()
    db.refresh(new_user)

    return UserOut(
        id=new_user.id,
        email=normalized_email,
        full_name=user_in.full_name,
        role=new_user.role,
        is_verified=new_user.is_verified,
        created_at=new_user.created_at,
    )


@router.post("/login", response_model=Token, response_model_exclude_none=True)
def login(request: Request, response: Response, login_data: UserLogin, db: Session = Depends(get_db)):
    user = UserRepository.find_by_email(db, login_data.email)
    if not user or not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
        )
    if not user.is_active:
        raise AppException(
            status_code=status.HTTP_403_FORBIDDEN,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Tài khoản của bạn hiện đang bị tạm khóa. Vui lòng liên hệ quản trị viên để được hỗ trợ.",
        )

    platform = _get_platform(request)
    access_token, raw_refresh, expires_in = AuthService.issue_session(
        db,
        user=user,
        platform=platform,
    )

    if platform == "web":
        _set_web_auth_cookies(response, raw_refresh)
        refresh_out = None
    else:
        refresh_out = raw_refresh

    identity = IdentityVaultRepository.get_decrypted_identity(db, user.id) or {}
    email = identity.get("email") or ""
    full_name = identity.get("full_name") or (email.split("@")[0] if email else "Người dùng")
    avatar_url = user.profile.avatar_url if user.profile else None

    return Token(
        access_token=access_token,
        token_type="bearer",
        expires_in=expires_in,
        refresh_token=refresh_out,
        user=UserOut(
            id=user.id,
            email=email,
            full_name=full_name,
            role=user.role,
            avatar_url=avatar_url,
            is_verified=user.is_verified,
            created_at=user.created_at,
        ),
    )


@router.post("/refresh", response_model=RefreshResponse, response_model_exclude_none=True)
def refresh_token(
    request: Request,
    response: Response,
    body: Optional[RefreshRequest] = Body(default=None),
    db: Session = Depends(get_db),
):
    platform = _get_platform(request)
    if platform == "web":
        verify_web_csrf(request)
        raw_refresh = request.cookies.get("refresh_token")
        if not raw_refresh:
            raise AppException(
                status_code=401,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Thiếu refresh token.",
            )
    else:
        if body is None or not body.refresh_token:
            raise AppException(
                status_code=400,
                code=ErrorCode.BAD_REQUEST,
                message="Thiếu refresh_token trong body.",
            )
        raw_refresh = body.refresh_token

    access_token, new_refresh, expires_in, _ = AuthService.refresh_session(
        db,
        raw_refresh_token=raw_refresh,
    )

    if platform == "web":
        _set_web_auth_cookies(response, new_refresh)
        refresh_out = None
    else:
        refresh_out = new_refresh

    return RefreshResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=expires_in,
        refresh_token=refresh_out,
    )


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    body: Optional[LogoutRequest] = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    platform = _get_platform(request)
    if platform == "web":
        verify_web_csrf(request)
        raw_refresh = request.cookies.get("refresh_token")
        AuthService.logout_session(db, raw_refresh_token=raw_refresh)
        _clear_web_auth_cookies(response)
    else:
        if body is None or not body.refresh_token:
            raise AppException(
                status_code=400,
                code=ErrorCode.BAD_REQUEST,
                message="Thiếu refresh_token trong body.",
            )
        AuthService.logout_session(db, raw_refresh_token=body.refresh_token)
    return {"message": "Đăng xuất thành công."}


@router.get("/me", response_model=UserOut)
def get_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    record_app_open(db, current_user.id)
    identity = IdentityVaultRepository.get_decrypted_identity(db, current_user.id) or {}
    email = identity.get("email") or ""
    full_name = identity.get("full_name") or (email.split("@")[0] if email else "Người dùng")
    avatar_url = current_user.profile.avatar_url if current_user.profile else None
    return UserOut(
        id=current_user.id,
        email=email,
        full_name=full_name,
        role=current_user.role,
        avatar_url=avatar_url,
        is_verified=current_user.is_verified,
        created_at=current_user.created_at,
    )


from typing import Literal
from fastapi import Response, status
from pydantic import BaseModel


class DeleteAccountIn(BaseModel):
    confirm: Literal["XÓA TÀI KHOẢN"]


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str
    confirm_password: str


@router.post("/change-password")
def change_password(
    request: Request,
    response: Response,
    payload: ChangePasswordRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đổi mật khẩu tài khoản hiện tại, thu hồi toàn bộ refresh token và gửi thông báo cố định."""
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise AppException(
            status_code=401,
            code=ErrorCode.AUTH_UNAUTHORIZED,
            message="Mật khẩu hiện tại không chính xác.",
        )

    if payload.new_password != payload.confirm_password:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Xác nhận mật khẩu mới không khớp.",
        )

    if payload.new_password == payload.current_password:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Mật khẩu mới phải khác mật khẩu hiện tại.",
        )

    pw = payload.new_password
    if (
        len(pw) < 8
        or len(pw) > 128
        or not any(ch.isalpha() for ch in pw)
        or not any(ch.isdigit() for ch in pw)
    ):
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Mật khẩu mới phải dài 8–128 ký tự và chứa cả chữ cái lẫn chữ số.",
        )

    current_user.hashed_password = get_password_hash(pw)
    db.query(RefreshToken).filter(
        RefreshToken.user_id == current_user.id,
        RefreshToken.is_revoked.is_(False),
    ).update({"is_revoked": True}, synchronize_session=False)

    create_notification_from_template(
        db,
        user_id=current_user.id,
        template_key="password_changed",
    )
    db.commit()

    if _get_platform(request) == "web":
        _clear_web_auth_cookies(response)

    return {"message": "Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại."}


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    request: Request,
    payload: DeleteAccountIn,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xóa ngay identity_vault và nội dung cá nhân trong một transaction; giữ ai_gateway_audit."""
    from app.models.professional import Appointment, Professional

    db.query(Appointment).filter(Appointment.user_id == current_user.id).delete(synchronize_session=False)
    db.query(Professional).filter(Professional.user_id == current_user.id).delete(synchronize_session=False)
    db.delete(current_user)
    db.commit()
    resp = Response(status_code=status.HTTP_204_NO_CONTENT)
    if _get_platform(request) == "web":
        _clear_web_auth_cookies(resp)
    return resp


def _resolve_current_family_id(request: Request, db: Session, user_id: str) -> Optional[str]:
    """Xác định family_id của phiên đang gọi request qua claim `sid` trong Bearer JWT hoặc cookie refresh_token."""
    from app.core.security import decode_access_token, hash_refresh_token

    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        payload = decode_access_token(auth_header[7:].strip())
        if payload and payload.get("sid"):
            return str(payload["sid"])

    raw_cookie = request.cookies.get("refresh_token")
    if raw_cookie:
        rec = (
            db.query(RefreshToken)
            .filter(
                RefreshToken.user_id == user_id,
                RefreshToken.token_hash == hash_refresh_token(raw_cookie),
            )
            .first()
        )
        if rec:
            return rec.family_id
    return None


@router.get("/sessions")
def list_my_auth_sessions(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liệt kê các phiên đăng nhập đang hoạt động của chính người dùng (đánh dấu phiên hiện tại)."""
    from datetime import datetime, timezone
    from app.core.responses import ok

    now_utc = datetime.now(timezone.utc)
    current_fid = _resolve_current_family_id(request, db, current_user.id)

    rows = (
        db.query(RefreshToken)
        .filter(
            RefreshToken.user_id == current_user.id,
            RefreshToken.is_revoked.is_(False),
        )
        .order_by(RefreshToken.created_at.desc())
        .all()
    )

    by_family: dict[str, dict] = {}
    for row in rows:
        exp = row.expires_at
        if exp is not None:
            exp_utc = exp.replace(tzinfo=timezone.utc) if exp.tzinfo is None else exp.astimezone(timezone.utc)
            if exp_utc <= now_utc:
                continue
        if row.family_id in by_family:
            continue
        by_family[row.family_id] = {
            "family_id": row.family_id,
            "platform": row.platform,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "expires_at": row.expires_at.isoformat() if row.expires_at else None,
            "is_current": bool(current_fid and row.family_id == current_fid),
        }

    items = sorted(
        by_family.values(),
        key=lambda s: (not s["is_current"], s["created_at"] or ""),
    )
    return ok(items)


@router.delete("/sessions/{family_id}")
def revoke_my_auth_session(
    family_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Thu hồi một phiên đăng nhập khác của chính người dùng.

    Bảo vệ nghiêm ngặt:
    - Kiểm tra chủ sở hữu (user_id == current_user.id); phiên không tồn tại hoặc thuộc người khác -> 404.
    - Chặn thu hồi phiên hiện tại (409) để tránh tự đăng xuất đột ngột.
    """
    from app.core.responses import ok

    current_fid = _resolve_current_family_id(request, db, current_user.id)
    if current_fid and family_id == current_fid:
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Không thể thu hồi phiên đăng nhập hiện tại. Hãy dùng chức năng Đăng xuất nếu muốn thoát thiết bị này.",
        )

    active_rows = (
        db.query(RefreshToken)
        .filter(
            RefreshToken.user_id == current_user.id,
            RefreshToken.family_id == family_id,
            RefreshToken.is_revoked.is_(False),
        )
        .all()
    )
    if not active_rows:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên đăng nhập cần thu hồi.",
        )

    for r in active_rows:
        r.is_revoked = True
    db.commit()
    return ok({"family_id": family_id, "revoked": True})


@router.post("/sessions/revoke-others")
def revoke_other_auth_sessions(
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đăng xuất khỏi toàn bộ các thiết bị/phiên khác, giữ nguyên phiên hiện tại."""
    from app.core.responses import ok

    current_fid = _resolve_current_family_id(request, db, current_user.id)
    if not current_fid:
        # Không xác định được family_id hiện tại -> tuyệt đối không thu hồi nhầm chính phiên đang gọi.
        return ok({"revoked_sessions": 0})

    query = db.query(RefreshToken).filter(
        RefreshToken.user_id == current_user.id,
        RefreshToken.is_revoked.is_(False),
        RefreshToken.family_id != current_fid,
    )

    rows = query.all()
    revoked_families = {r.family_id for r in rows}
    for r in rows:
        r.is_revoked = True
    db.commit()
    return ok({"revoked_sessions": len(revoked_families)})
