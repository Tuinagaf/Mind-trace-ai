"""Bộ phát hiện tín hiệu khủng hoảng tự hại chạy cục bộ (không lưu nội dung)."""

from dataclasses import dataclass
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.services.crisis_service import CrisisService


@dataclass(frozen=True)
class CrisisDetectionResult:
    is_crisis: bool
    detected_types: List[str]
    emergency_contacts: Dict[str, str]


class CrisisDetector:
    """Phát hiện từ khóa tự hại cục bộ (có dấu & không dấu) bằng cách tái sử dụng CrisisService."""

    @staticmethod
    def detect(text: str, db: Optional[Session] = None) -> CrisisDetectionResult:
        has_signal, contacts = CrisisService.detect_crisis_signal(text or "", db=db)
        detected_types: List[str] = ["self_harm_crisis"] if has_signal else []
        return CrisisDetectionResult(
            is_crisis=has_signal,
            detected_types=detected_types,
            emergency_contacts=contacts,
        )
