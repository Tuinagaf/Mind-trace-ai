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
