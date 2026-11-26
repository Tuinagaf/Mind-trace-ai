import uuid
from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, String
from app.core.database import Base


class SupportContact(Base):
    __tablename__ = "support_contacts"

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    label = Column(String(255), nullable=False)
    phone = Column(String(32), nullable=False)
    provider = Column(String(120), nullable=False, default="")
    verified_source = Column(String(255), nullable=False, default="")
    verified_on = Column(String(32), nullable=False, default="")
    published = Column(Boolean, nullable=False, default=False)
    updated_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
