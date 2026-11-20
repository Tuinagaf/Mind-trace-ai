from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.security import create_access_token, get_password_hash, verify_password
from app.models.user import User
from app.repositories.consent_repository import ConsentRepository
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.repositories.user_repository import UserRepository
from app.schemas.schemas import Token, UserCreate, UserLogin, UserOut

router = APIRouter(prefix="/auth", tags=["Authentication"])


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


@router.post("/login", response_model=Token)
def login(response: Response, login_data: UserLogin, db: Session = Depends(get_db)):
    user = UserRepository.find_by_email(db, login_data.email)
    if not user or not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
        )

    token = create_access_token(subject=user.id, role=user.role)

    response.set_cookie(
        key="access_token",
        value=f"Bearer {token}",
        httponly=True,
        secure=False,  # True in production HTTPS
        samesite="lax",
        max_age=60 * 60 * 24 * 7,
    )

    identity = IdentityVaultRepository.get_decrypted_identity(db, user.id) or {}
    email = identity.get("email") or ""
    full_name = identity.get("full_name") or (email.split("@")[0] if email else "Người dùng")
    avatar_url = user.profile.avatar_url if user.profile else None

    return Token(
        access_token=token,
        token_type="bearer",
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


@router.post("/logout")
def logout(response: Response, current_user: User = Depends(get_current_user)):
    response.delete_cookie(key="access_token")
    return {"message": "Đăng xuất thành công."}


@router.get("/me", response_model=UserOut)
def get_me(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
