"""Secure media storage (images & videos) and shareable items helper for 1-1 & Consultation Chat."""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode

_SAFE_INTERNAL_PATH_RE = re.compile(r"^/(community|wellness-plan|knowledge|journal|experts)(/[A-Za-z0-9_?=&%-]+)?$")


def sanitize_chat_attachment(msg_type: str, raw_attachment: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Whitelist an toàn cho attachment của tin nhắn chia sẻ (chặn media_ref IDOR & javascript: XSS)."""
    if msg_type not in ("share_post", "share_exercise", "share_expert"):
        return None
    if not raw_attachment or not isinstance(raw_attachment, dict):
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Thiếu dữ liệu đính kèm khi chia sẻ nội dung.",
        )

    clean: Dict[str, Any] = {}
    if msg_type == "share_post":
        allowed_str = ("post_id", "title", "topic_code", "description", "excerpt", "author_name")
        for k in allowed_str:
            v = raw_attachment.get(k)
            if isinstance(v, str) and v.strip():
                clean[k] = v.strip()[:300]
        post_id = clean.get("post_id")
        raw_url = str(raw_attachment.get("url") or "").strip()
        if post_id and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", post_id):
            clean["url"] = raw_url if (raw_url.startswith(f"/community/{post_id}") and _SAFE_INTERNAL_PATH_RE.match(raw_url)) else f"/community/{post_id}"
        elif raw_url and _SAFE_INTERNAL_PATH_RE.match(raw_url):
            clean["url"] = raw_url
        else:
            clean["url"] = "/community"
    elif msg_type == "share_expert":
        allowed_str = ("expert_id", "professional_id", "full_name", "title", "specialty", "hourly_rate", "avatar_url")
        for k in allowed_str:
            v = raw_attachment.get(k)
            if isinstance(v, str) and v.strip():
                if k == "avatar_url" and not (v.strip().startswith("/uploads/") or v.strip().startswith("https://") or v.strip().startswith("http://")):
                    continue
                clean[k] = v.strip()[:300]
        expert_id = clean.get("expert_id") or clean.get("professional_id")
        raw_url = str(raw_attachment.get("url") or "").strip()
        if expert_id and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", expert_id):
            clean["expert_id"] = expert_id
            clean["url"] = raw_url if (raw_url.startswith(f"/experts/{expert_id}") and _SAFE_INTERNAL_PATH_RE.match(raw_url)) else f"/experts/{expert_id}"
        elif raw_url and _SAFE_INTERNAL_PATH_RE.match(raw_url):
            clean["url"] = raw_url
        else:
            clean["url"] = "/experts"
    else:
        allowed_str = ("id", "exercise_id", "title", "category", "description", "short_description")
        for k in allowed_str:
            v = raw_attachment.get(k)
            if isinstance(v, str) and v.strip():
                clean[k] = v.strip()[:300]
        dur = raw_attachment.get("duration_minutes")
        if isinstance(dur, (int, float)) and 0 < dur <= 180:
            clean["duration_minutes"] = int(dur)
        ex_id = clean.get("exercise_id") or clean.get("id")
        raw_url = str(raw_attachment.get("url") or "").strip()
        if ex_id and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", ex_id):
            if raw_url and "exercise=" in raw_url and _SAFE_INTERNAL_PATH_RE.match(raw_url):
                clean["url"] = raw_url
            else:
                clean["url"] = f"/wellness-plan?exercise={ex_id}&tab=library"
        elif raw_url and _SAFE_INTERNAL_PATH_RE.match(raw_url):
            clean["url"] = raw_url
        else:
            clean["url"] = "/wellness-plan?tab=library"
    return clean

MAX_CHAT_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_CHAT_VIDEO_BYTES = 50 * 1024 * 1024  # 50 MB

WELLNESS_SHAREABLE_EXERCISES: List[dict] = [
    {
        "id": "ex-breath-446",
        "title": "Thở chậm 4-4-6 làm dịu hệ thần kinh",
        "category": "Thư giãn tức thì",
        "duration_minutes": 5,
        "description": "Hít vào 4 giây, giữ nhẹ 4 giây, thở ra chậm 6 giây trong 5 chu kỳ giúp hạ nhịp tim và giảm căng thẳng.",
        "url": "/wellness-plan",
    },
    {
        "id": "ex-grounding-54321",
        "title": "Kỹ thuật tiếp đất 5-4-3-2-1",
        "category": "Giảm lo âu",
        "duration_minutes": 5,
        "description": "Gọi tên 5 thứ nhìn thấy, 4 thứ chạm được, 3 âm thanh, 2 mùi hương và 1 vị để đưa tâm trí về hiện tại.",
        "url": "/wellness-plan",
    },
    {
        "id": "ex-sleep-winddown",
        "title": "Nghi thức thả lỏng trước giấc ngủ",
        "category": "Giấc ngủ",
        "duration_minutes": 15,
        "description": "Rời màn hình 30 phút, viết 3 điều đã hoàn thành hôm nay và thả lỏng từng nhóm cơ từ vai xuống bàn chân.",
        "url": "/wellness-plan",
    },
    {
        "id": "ex-thought-reframe",
        "title": "Ghi chép & Tái cấu trúc suy nghĩ (CBT)",
        "category": "Nhận thức hành vi",
        "duration_minutes": 10,
        "description": "Viết ra suy nghĩ gây lo lắng, kiểm chứng bằng chứng khách quan và tìm một góc nhìn cân bằng hơn.",
        "url": "/journal",
    },
    {
        "id": "ex-mindful-walk",
        "title": "Đi bộ chánh niệm 10 phút",
        "category": "Phục hồi năng lượng",
        "duration_minutes": 10,
        "description": "Bước chậm ngoài trời, chú ý cảm giác bàn chân chạm đất, ánh sáng và hơi thở tự nhiên.",
        "url": "/wellness-plan",
    },
]


def detect_chat_media_magic(data: bytes) -> Optional[Tuple[str, str, str]]:
    """Trả về (kind: 'image'|'video', ext, mime_type) dựa trên magic bytes thực tế."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image", ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image", ".png", "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image", ".webp", "image/webp"
    if data.startswith(b"GIF87a") or data.startswith(b"GIF89a"):
        return "image", ".gif", "image/gif"
    # MP4 / MOV / HEIC ISO Base Media File Format: bytes 4..8 == b'ftyp'
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12].lower()
        if brand in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"):
            return "image", ".heic", "image/heic"
        if brand.startswith(b"qt"):
            return "video", ".mov", "video/quicktime"
        return "video", ".mp4", "video/mp4"
    # QuickTime MOV starting with wide/moov/mdat atom (some iOS exports)
    if len(data) >= 8 and data[4:8] in (b"moov", b"wide", b"mdat", b"free"):
        return "video", ".mov", "video/quicktime"
    # WebM / Matroska EBML header
    if data.startswith(b"\x1a\x45\xdf\xa3"):
        return "video", ".webm", "video/webm"
    return None


def _media_dir() -> Path:
    base = Path(settings.COMMUNITY_UPLOAD_DIR or "./uploads/community")
    target = base / "chat_media"
    target.mkdir(parents=True, exist_ok=True)
    return target


def save_chat_media(data: bytes) -> Tuple[str, str, str]:
    """Validate và lưu ảnh/video chat; trả (ref, kind, mime_type)."""
    detected = detect_chat_media_magic(data)
    if detected is None:
        raise AppException(
            status_code=415,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF, HEIC) hoặc video (MP4, MOV, WEBM).",
        )
    kind, ext, mime = detected
    max_size = MAX_CHAT_IMAGE_BYTES if kind == "image" else MAX_CHAT_VIDEO_BYTES
    if len(data) > max_size:
        mb = max_size // (1024 * 1024)
        raise AppException(
            status_code=413,
            code=ErrorCode.VALIDATION_ERROR,
            message=f"Tệp {kind} vượt quá dung lượng tối đa {mb} MB.",
        )

    safe_name = f"{uuid.uuid4().hex}{ext}"
    dest = _media_dir() / safe_name
    dest.write_bytes(data)
    return safe_name, kind, mime


def read_chat_media(ref: str) -> Tuple[bytes, str]:
    base_resolved = _media_dir().resolve()
    safe_ref = Path(ref).name
    file_path = (base_resolved / safe_ref).resolve()
    if not file_path.is_file() or not str(file_path).startswith(str(base_resolved)):
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy tệp phương tiện.",
        )
    ext = file_path.suffix.lower()
    mime_map = {
        ".jpg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".gif": "image/gif",
        ".heic": "image/heic",
        ".mp4": "video/mp4",
        ".mov": "video/quicktime",
        ".webm": "video/webm",
    }
    return file_path.read_bytes(), mime_map.get(ext, "application/octet-stream")
