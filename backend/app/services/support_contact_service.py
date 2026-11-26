import re
from sqlalchemy.orm import Session

from app.models.support_contact import SupportContact


def validate_support_phone(phone: str) -> str:
    normalized = re.sub(r"\s+", "", phone or "")
    if not re.fullmatch(r"\d{8,11}", normalized):
        raise ValueError("Số điện thoại hỗ trợ phải gồm 8–11 chữ số.")
    return normalized


def get_published_support_contacts(db: Session) -> list[SupportContact]:
    return (
        db.query(SupportContact)
        .filter(SupportContact.published.is_(True))
        .order_by(SupportContact.updated_at.desc())
        .all()
    )
