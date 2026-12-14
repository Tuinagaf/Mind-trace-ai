"""Local crisis signal detection (accented + unaccented Vietnamese, idiom-safe)."""

from __future__ import annotations

import unicodedata
from typing import Dict, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.config import settings

# Cụm từ khủng hoảng tự hại có dấu rõ ràng (tránh từ đơn 'chết' gây bắt nhầm thành ngữ đời thường)
CRISIS_KEYWORDS = [
    "tự tử",
    "tự sát",
    "tự hại",
    "tự làm hại",
    "muốn chết",
    "chết đi cho xong",
    "nghĩ đến cái chết",
    "không muốn sống",
    "chán sống",
    "kết thúc cuộc sống",
    "kết thúc cuộc đời",
    "kết liễu cuộc đời",
    "cắt cổ tay",
    "nhảy lầu",
    "nhảy cầu",
    "uống thuốc ngủ quá liều",
    "uống thuốc ngủ tự tử",
    "chấm dứt tất cả",
    "buông xuôi tất cả",
    "hết hy vọng sống",
]

# Cụm từ không dấu tương ứng để không bị lọt khi người dùng gõ không dấu tiếng Việt
CRISIS_KEYWORDS_NORM = [
    "tu tu",
    "tu sat",
    "tu hai",
    "tu lam hai",
    "muon chet",
    "chet di cho xong",
    "nghi den cai chet",
    "khong muon song",
    "chan song",
    "ket thuc cuoc song",
    "ket thuc cuoc doi",
    "ket lieu cuoc doi",
    "cat co tay",
    "nhay lau",
    "nhay cau",
    "uong thuoc ngu qua lieu",
    "uong thuoc ngu tu tu",
    "cham dut tat ca",
    "buong xuoi tat ca",
    "het hy vong song",
]

# Thành ngữ đời thường chứa từ "chết" không phải tín hiệu tự hại
_SAFE_IDIOMS_NORM = (
    "met chet",
    "doi chet",
    "cuoi chet",
    "chet do",
    "chet tiet",
    "chet mat",
    "vui chet",
    "lanh chet",
    "nong chet",
    "buon ngu chet",
    "so chet",
)


def _norm_vi(text: str) -> str:
    s = (text or "").replace("đ", "d").replace("Đ", "d")
    decomposed = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(stripped.lower().split())


def resolve_crisis_hotline_numbers(db: Optional[Session] = None) -> Tuple[str, str]:
    """Return (primary_hotline, emergency_phone) from DB emergency_hotlines if available, else config fallback."""
    emergency = settings.EMERGENCY_AMBULANCE_PHONE or "115"
    primary = settings.EMERGENCY_FALLBACK_HOTLINE.get("number") or emergency
    if db is not None:
        try:
            from app.models.hotline import EmergencyHotline

            row = (
                db.query(EmergencyHotline)
                .filter(EmergencyHotline.is_active.is_(True))
                .order_by(EmergencyHotline.priority.asc())
                .first()
            )
            if row and (row.number or "").strip():
                primary = row.number.strip()
        except Exception:
            pass
    return primary, emergency


class CrisisService:
    @staticmethod
    def detect_crisis_signal(text: str, db: Optional[Session] = None) -> Tuple[bool, Dict[str, str]]:
        """Detect self-harm crisis signals (accented & unaccented Vietnamese) while avoiding everyday idioms."""
        raw = (text or "").strip()
        text_lower = raw.lower()
        norm = _norm_vi(raw)

        # Remove safe idioms before normalized matching so e.g. "mệt chết mất thôi" doesn't false-positive
        cleaned_norm = norm
        for idiom in _SAFE_IDIOMS_NORM:
            cleaned_norm = cleaned_norm.replace(idiom, " ")

        has_signal = any(kw in text_lower for kw in CRISIS_KEYWORDS) or any(
            kw in cleaned_norm for kw in CRISIS_KEYWORDS_NORM
        )

        primary_phone, emergency_phone = resolve_crisis_hotline_numbers(db)
        contacts = {
            "hotline_name": "Đường dây nóng hỗ trợ tâm lý khẩn cấp Việt Nam",
            "phone": primary_phone,
            "emergency_phone": emergency_phone,
            "availability": "24/7 Miễn phí & Bảo mật",
            "message": "Nếu bạn đang có suy nghĩ tự làm hại hoặc cảm thấy không thể chịu đựng thêm nữa, xin vui lòng gọi ngay để được trợ giúp y tế khẩn cấp.",
        }

        return has_signal, contacts
