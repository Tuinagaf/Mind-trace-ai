"""Repository cho `User` và tìm kiếm đăng nhập qua `email_blind_index` (không lưu DI dạng rõ)."""

from typing import Optional

from sqlalchemy.orm import Session, joinedload

from app.core.encryption import compute_blind_index
from app.models.user import User, UserProfile, UserRoleEnum
from app.repositories.identity_vault_repository import IdentityVaultRepository


class UserRepository:
    @staticmethod
    def find_by_email(db: Session, email: str) -> Optional[User]:
        blind_idx = compute_blind_index(email)
        return (
            db.query(User)
            .options(joinedload(User.profile), joinedload(User.identity_vault))
            .filter(User.email_blind_index == blind_idx)
            .first()
        )

    @staticmethod
    def create_user(
        db: Session,
        email: str,
        hashed_password: str,
        full_name: str,
        role: str = UserRoleEnum.USER.value,
        is_verified: bool = False,
    ) -> User:
        normalized_email = email.strip().lower()
        user = User(
            email_blind_index=compute_blind_index(normalized_email),
            hashed_password=hashed_password,
            role=role,
            is_active=True,
            is_verified=is_verified,
        )
        db.add(user)
        db.flush()

        profile = UserProfile(user_id=user.id)
        db.add(profile)
        db.flush()
        db.refresh(user)

        IdentityVaultRepository.upsert_identity(
            db=db,
            user_id=user.id,
            full_name=full_name,
            email=normalized_email,
        )
        return user
