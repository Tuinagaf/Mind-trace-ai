"""Danh mục chủ đề và tùy chọn cộng đồng (tách biệt khỏi TOPIC_CODES của chat)."""

from typing import Dict

COMMUNITY_TOPICS: Dict[str, str] = {
    "talk": "Tâm sự",
    "study_work": "Học tập & Công việc",
    "love_family": "Tình cảm & Gia đình",
    "healing": "Chữa lành",
    "knowledge": "Kiến thức",
    "sleep_rest": "Giấc ngủ & Nghỉ ngơi",
    "mindfulness": "Chánh niệm & Tự chăm sóc",
    "relationships": "Quan hệ & Giao tiếp",
}

REPLY_INTENTS: frozenset[str] = frozenset(
    {
        "listen",
        "encourage",
        "advice",
        "experiences",
    }
)

REACTION_KINDS: frozenset[str] = frozenset(
    {
        "empathy",
        "listen",
        "encourage",
    }
)
