import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, DateTime, Index, Integer, String, Text
from app.core.database import Base


class ScreeningScale(Base):
    __tablename__ = "screening_scales"
    __table_args__ = (Index("ix_screening_scales_code_status", "scale_code", "status"),)

    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    scale_code = Column(String(20), nullable=False)
    version = Column(Integer, nullable=False, default=1)
    min_score = Column(Integer, nullable=False)
    max_score = Column(Integer, nullable=False)
    level_label = Column(String(64), nullable=False)
    recommendation = Column(Text, nullable=False, default="")
    source = Column(String(255), nullable=False, default="")
    status = Column(String(20), nullable=False, default="draft")
    approved_by = Column(String(120), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
