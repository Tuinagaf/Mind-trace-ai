"""Danh mục mã chủ đề chuẩn cho phiên trò chuyện (không lưu nhãn tự do)."""

TOPIC_CODES: frozenset[str] = frozenset(
    {
        "sleep",
        "work",
        "study",
        "family",
        "romance",
        "finance",
        "physical_health",
        "loneliness",
    }
)


def is_valid_topic(code: str) -> bool:
    """Kiểm tra mã chủ đề có thuộc danh mục cho phép hay không."""
    return code in TOPIC_CODES
