"""Repository cho `User` và tìm kiếm đăng nhập qua `email_blind_index`."""

from typing import Optional

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.encryption import compute_blind_index
from app.models.user import User, UserProfile, UserRoleEnum


class UserRepository:
    @staticmethod
    def find_by_email(db: Session, email: str) -> Optional[User]:
        blind_idx = compute_blind_index(email)
        user = (
            db.query(User)
            .options(joinedload(User.profile))
            .filter(User.email_blind_index == blind_idx)
            .first()
        )
        if user:
            return user

        # Fallback cho dữ liệu cũ chưa chạy migrate_encrypt_existing.py
        normalized = email.strip().lower()
        return (
            db.query(User)
            .options(joinedload(User.profile))
            .filter(func.lower(User.email) == normalized)
            .first()
        )

    @staticmethod
    def create_user(
        db: Session,
        email: str,
        hashed_password: str,
        full_name: str,
    ) -> User:
        normalized_email = email.strip().lower()
        user = User(
            email=normalized_email,
            email_blind_index=compute_blind_index(normalized_email),
            hashed_password=hashed_password,
            role=UserRoleEnum.USER.value,
            is_active=True,
            is_verified=False,
        )
        db.add(user)
        db.flush()

        profile = UserProfile(
            user_id=user.id,
            full_name=full_name,
        )
        db.add(profile)
        return user
