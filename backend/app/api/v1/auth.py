from fastapi import APIRouter, Depends, HTTPException, status, Response
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.core.security import verify_password, get_password_hash, create_access_token
from app.models.models import User, UserProfile, UserRoleEnum
from app.schemas.schemas import UserCreate, UserLogin, UserOut, Token

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def register(user_in: UserCreate, db: Session = Depends(get_db)):
    # Check if user already exists
    existing = db.query(User).filter(User.email == user_in.email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email này đã được đăng ký trên hệ thống.",
        )

    # Force role to USER (users cannot assign themselves privileged roles)
    new_user = User(
        email=user_in.email,
        hashed_password=get_password_hash(user_in.password),
        role=UserRoleEnum.USER.value,
        is_active=True,
        is_verified=False,
    )
    db.add(new_user)
    db.flush()

    # Create profile
    profile = UserProfile(
        user_id=new_user.id,
        full_name=user_in.full_name,
    )
    db.add(profile)
    db.commit()
    db.refresh(new_user)

    return UserOut(
        id=new_user.id,
        email=new_user.email,
        full_name=user_in.full_name,
        role=new_user.role,
        is_verified=new_user.is_verified,
        created_at=new_user.created_at,
    )


@router.post("/login", response_model=Token)
def login(response: Response, login_data: UserLogin, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == login_data.email).first()
    if not user or not verify_password(login_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoặc mật khẩu không chính xác.",
        )

    token = create_access_token(subject=user.id, role=user.role)

    # Set HTTP-only cookie for secure browser access
    response.set_cookie(
        key="access_token",
        value=f"Bearer {token}",
        httponly=True,
        secure=False,  # True in production HTTPS
        samesite="lax",
        max_age=60 * 60 * 24 * 7,
    )

    full_name = user.profile.full_name if user.profile else user.email.split("@")[0]
    avatar_url = user.profile.avatar_url if user.profile else None

    return Token(
        access_token=token,
        token_type="bearer",
        user=UserOut(
            id=user.id,
            email=user.email,
            full_name=full_name,
            role=user.role,
            avatar_url=avatar_url,
            is_verified=user.is_verified,
            created_at=user.created_at,
        ),
    )


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(key="access_token")
    return {"message": "Đăng xuất thành công."}


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    full_name = current_user.profile.full_name if current_user.profile else current_user.email.split("@")[0]
    avatar_url = current_user.profile.avatar_url if current_user.profile else None

    return UserOut(
        id=current_user.id,
        email=current_user.email,
        full_name=full_name,
        role=current_user.role,
        avatar_url=avatar_url,
        is_verified=current_user.is_verified,
        created_at=current_user.created_at,
    )

