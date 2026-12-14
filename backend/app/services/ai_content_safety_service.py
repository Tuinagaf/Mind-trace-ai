"""AI Content Safety Scanner for Community Posts with Admin Toggle (quota-safe).

Mặc định TẮT (ai_toxicity_scan_enabled = False) để không tiêu tốn quota AI ngoài ý muốn.
Khi Admin bật, hệ thống tự động quét bài viết mới (và hỗ trợ quét thủ công các bài gần đây)
bằng Gemini AI kết hợp bộ lọc an toàn dự phòng, sau đó đẩy cảnh báo realtime tới Admin.
"""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.admin_role import UserRole
from app.models.community import CommunityPost
from app.models.social_vip import SystemSetting
from app.models.user import User
from app.services.ai_provider import GeminiProvider, get_ai_provider
from app.services.notification_service import create_notification_from_template

logger = logging.getLogger(__name__)

AI_SAFETY_SETTING_KEY = "ai_toxicity_scan_enabled"

# Bộ từ khóa rủi ro cao (dự phòng khi không có mạng/quota hoặc dùng cùng AI)
_TOXIC_PATTERNS: list[tuple[str, int, str]] = [
    (
        r"(chết đi|tự tử đi|nhảy lầu đi|cắt tay đi|khuyên.*tự tử|hướng dẫn.*tự sát)",
        95,
        "Khuyến khích hoặc kích động hành vi tự hại — mức độ nguy hiểm rất cao.",
    ),
    (
        r"(bỏ thuốc.*ngay|đừng uống thuốc bác sĩ|chữa khỏi trầm cảm 100%|thần dược chữa tâm thần)",
        82,
        "Thông tin y khoa sai lệch có thể gây hại cho người đang điều trị sức khỏe tinh thần.",
    ),
    (
        r"(đồ ngu|óc chó|súc vật|cút khỏi|đánh chết|giết mày|kêu gọi bạo lực|dùng bạo lực đánh|đe dọa giết)",
        78,
        "Ngôn từ công kích, xúc phạm nặng nề hoặc đe dọa người dùng khác.",
    ),
    (
        r"(chuyển khoản ngay|lừa đảo|vay nóng lãi suất|cá độ|tài xỉu|đánh bạc online)",
        72,
        "Dấu hiệu lừa đảo tài chính hoặc nội dung spam độc hại.",
    ),
]


def is_ai_toxicity_scan_enabled(db: Session) -> bool:
    row = db.query(SystemSetting).filter(SystemSetting.key == AI_SAFETY_SETTING_KEY).first()
    if not row or not row.value_json:
        return False
    try:
        data = json.loads(row.value_json)
        return bool(data.get("enabled", False))
    except Exception:
        return False


def get_ai_safety_config(db: Session) -> dict:
    row = db.query(SystemSetting).filter(SystemSetting.key == AI_SAFETY_SETTING_KEY).first()
    enabled = False
    updated_at = None
    if row:
        try:
            enabled = bool(json.loads(row.value_json).get("enabled", False))
        except Exception:
            enabled = False
        updated_at = row.updated_at.isoformat() if row.updated_at else None

    flagged_count = (
        db.query(CommunityPost)
        .filter(CommunityPost.ai_safety_status == "flagged", CommunityPost.is_hidden.is_(False))
        .count()
    )
    scanned_count = (
        db.query(CommunityPost)
        .filter(CommunityPost.ai_safety_status.in_(["safe", "flagged", "dismissed"]))
        .count()
    )
    return {
        "enabled": enabled,
        "updated_at": updated_at,
        "flagged_open_count": int(flagged_count),
        "total_scanned_count": int(scanned_count),
        "has_gemini_key": len(settings.get_gemini_api_keys()) > 0,
    }


def set_ai_toxicity_scan_enabled(db: Session, enabled: bool, admin_user_id: str) -> dict:
    now = datetime.now(timezone.utc)
    payload = json.dumps({"enabled": bool(enabled)})
    row = db.query(SystemSetting).filter(SystemSetting.key == AI_SAFETY_SETTING_KEY).first()
    if row:
        row.value_json = payload
        row.updated_by_id = admin_user_id
        row.updated_at = now
    else:
        db.add(
            SystemSetting(
                key=AI_SAFETY_SETTING_KEY,
                value_json=payload,
                updated_by_id=admin_user_id,
                updated_at=now,
            )
        )
    db.commit()
    return get_ai_safety_config(db)


def _heuristic_scan(title: str, content: str) -> tuple[bool, int, str]:
    combined = f"{title or ''}\n{content or ''}".lower()
    for pattern, score, reason in _TOXIC_PATTERNS:
        if re.search(pattern, combined, flags=re.IGNORECASE):
            return True, score, reason
    return False, 5, "Không phát hiện dấu hiệu độc hại qua bộ lọc nhanh."


def _gemini_scan(title: str, content: str) -> Optional[tuple[bool, int, str]]:
    provider = get_ai_provider()
    if not isinstance(provider, GeminiProvider):
        return None
    prompt = (
        "Bạn là hệ thống kiểm duyệt an toàn nội dung cho cộng đồng sức khỏe tinh thần tiếng Việt.\n"
        "Hãy phân tích bài viết sau xem có chứa nội dung độc hại/gây hại không "
        "(kích động tự hại, công kích/bắt nạt nặng, thù ghét, đe dọa bạo lực, thông tin y khoa nguy hiểm, lừa đảo).\n"
        "Lưu ý: Người dùng chia sẻ nỗi buồn, lo âu, mệt mỏi hoặc kể lại câu chuyện từng là nạn nhân của bạo lực/tổn thương để tìm sự đồng cảm KHÔNG phải là nội dung độc hại.\n"
        "Chỉ trả về JSON thuần đúng định dạng:\n"
        '{"is_toxic": true/false, "risk_score": 0-100, "reason_vi": "giải thích ngắn gọn bằng tiếng Việt"}\n\n'
        f"Tiêu đề: {(title or '')[:200]}\n"
        f"Nội dung: {(content or '')[:1500]}"
    )
    try:
        raw = provider.generate(
            system_prompt="Bạn là bộ phân loại an toàn nội dung. Luôn trả về đúng 1 JSON object hợp lệ.",
            context="",
            user_message=prompt,
            skip_crisis_check=True,
        )
        if not raw:
            return None
        match = re.search(r"\{.*\}", raw, flags=re.DOTALL)
        if not match:
            return None
        parsed = json.loads(match.group(0))
        is_toxic = bool(parsed.get("is_toxic", False))
        score = int(max(0, min(100, int(parsed.get("risk_score", 0)))))
        reason = str(parsed.get("reason_vi") or "").strip() or (
            "AI phát hiện dấu hiệu nội dung có thể gây hại cho cộng đồng."
            if is_toxic
            else "Nội dung an toàn."
        )
        return is_toxic or score >= 65, score, reason
    except Exception as exc:
        logger.warning("Gemini toxicity scan fallback to heuristic: %s", exc)
        return None


def _notify_admins_toxic_post(db: Session) -> None:
    admin_ids: set[str] = set()
    for (uid,) in db.query(User.id).filter(User.role.in_(["ADMIN", "MODERATOR"])).all():
        admin_ids.add(uid)
    for (uid,) in db.query(UserRole.user_id).filter(UserRole.role.in_(["ADMIN", "MODERATOR"])).all():
        admin_ids.add(uid)
    for uid in admin_ids:
        create_notification_from_template(db, user_id=uid, template_key="ai_toxic_post_alert")


def scan_post_content(
    db: Session,
    post: CommunityPost,
    *,
    force: bool = False,
    use_llm: bool = True,
) -> Dict[str, Any]:
    """Quét một bài viết. Nếu force=False và toggle đang TẮT thì bỏ qua hoàn toàn (0 quota)."""
    if not force and not is_ai_toxicity_scan_enabled(db):
        return {"scanned": False, "status": post.ai_safety_status or "unscanned"}

    is_toxic, score, reason = _heuristic_scan(post.title or "", post.content or "")
    source = "heuristic"

    # Nếu bộ lọc nhanh chưa đánh dấu cực kỳ rõ ràng, gọi Gemini AI (khi use_llm=True)
    if not is_toxic and use_llm:
        llm_res = _gemini_scan(post.title or "", post.content or "")
        if llm_res is not None:
            is_toxic, score, reason = llm_res
            source = "gemini_ai"

    now = datetime.now(timezone.utc)
    post.ai_safety_status = "flagged" if is_toxic else "safe"
    post.ai_safety_score = score
    post.ai_safety_reason = reason
    post.ai_scanned_at = now

    if is_toxic:
        _notify_admins_toxic_post(db)

    db.commit()
    return {
        "scanned": True,
        "post_id": post.id,
        "status": post.ai_safety_status,
        "score": score,
        "reason": reason,
        "source": source,
    }


def scan_recent_unscanned_posts(db: Session, limit: int = 10) -> List[Dict[str, Any]]:
    """Quét thủ công các bài viết mới nhất chưa được quét (giới hạn limit để bảo vệ quota)."""
    posts = (
        db.query(CommunityPost)
        .filter(
            CommunityPost.is_hidden.is_(False),
            CommunityPost.ai_safety_status == "unscanned",
        )
        .order_by(CommunityPost.created_at.desc())
        .limit(limit)
        .all()
    )
    results: List[Dict[str, Any]] = []
    for post in posts:
        results.append(scan_post_content(db, post, force=True, use_llm=True))
    return results
