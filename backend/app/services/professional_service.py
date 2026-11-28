"""Shared professional verification and user-role synchronization helpers."""

from sqlalchemy.orm import Session

from app.models.professional import Professional
from app.models.user import User


def sync_professional_verification_status(
    db: Session,
    pro: Professional,
    is_verified: bool,
) -> Professional:
    """Cập nhật pro.is_verified và đồng bộ users.role trong cùng transaction.

    - Khi is_verified=True: đặt users.role = "professional".
    - Khi is_verified=False: hạ users.role về "user" nếu đang là "professional".
    Hàm không gọi db.commit(); caller chịu trách nhiệm commit trong cùng transaction.
    """
    pro.is_verified = is_verified
    pro_user = db.query(User).filter(User.id == pro.user_id).first()
    if pro_user is not None:
        if is_verified:
            pro_user.role = "professional"
        elif pro_user.role == "professional":
            pro_user.role = "user"
    return pro
