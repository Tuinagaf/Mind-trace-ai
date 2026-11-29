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
    allowed, retry_after = get_rate_limiter().check(f"rl:auth:{ip}", limit=10, window_seconds=60)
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
    return Response(status_code=status.HTTP_204_NO_CONTENT)
