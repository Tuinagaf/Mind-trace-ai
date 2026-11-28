"""Dữ liệu câu hỏi và quy tắc gợi ý cho phiên sàng lọc (không chẩn đoán, không tên bệnh)."""

from typing import Any, Dict, List, Optional

MAX_SCREENING_ROUNDS = 6
MIN_ITEMS_TO_COMPLETE = 5
SCREENING_SCALE_CODE = "CHAT-SCREENING"

ELEVATED_MESSAGE = (
    "Chỉ số của bạn ở một số mục đang cao hơn bình thường. "
    "Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Bạn nên trao đổi với chuyên gia."
)
UNVERIFIED_SCALE_NOTE = "chưa xác nhận thang đo"

_FIVE_OPTIONS: List[Dict[str, Any]] = [
    {"option_code": "never", "label_vi": "Không hề", "score": 0},
    {"option_code": "rarely", "label_vi": "Hiếm khi (1–2 ngày)", "score": 1},
    {"option_code": "sometimes", "label_vi": "Thỉnh thoảng (vài ngày)", "score": 2},
    {"option_code": "often", "label_vi": "Thường xuyên (hơn nửa số ngày)", "score": 3},
    {"option_code": "almost_daily", "label_vi": "Gần như mỗi ngày", "score": 3},
]

SCREENING_ITEMS: List[Dict[str, Any]] = [
    {
        "item_code": "sleep",
        "topic_code": "sleep",
        "question_vi": "Trong 2 tuần gần đây, bạn có gặp khó khăn khi đi vào giấc ngủ hoặc ngủ không sâu giấc không?",
        "options": _FIVE_OPTIONS,
    },
    {
        "item_code": "tension_load",
        "topic_code": "work",
        "question_vi": "Trong 2 tuần gần đây, bạn có thường cảm thấy căng thẳng, bồn chồn hoặc khó thả lỏng không?",
        "options": _FIVE_OPTIONS,
    },
    {
        "item_code": "interest",
        "topic_code": "loneliness",
        "question_vi": "Trong 2 tuần gần đây, bạn có thấy giảm hứng thú với các hoạt động thường ngày không?",
        "options": _FIVE_OPTIONS,
    },
    {
        "item_code": "work_pressure",
        "topic_code": "work",
        "question_vi": "Áp lực từ công việc hoặc học tập gần đây có làm xáo trộn sinh hoạt hằng ngày của bạn không?",
        "options": _FIVE_OPTIONS,
    },
    {
        "item_code": "energy",
        "topic_code": "physical_health",
        "question_vi": "Trong 2 tuần gần đây, bạn có thường cảm thấy thiếu năng lượng hoặc khó tập trung không?",
        "options": _FIVE_OPTIONS,
    },
    {
        "item_code": "support",
        "topic_code": "family",
        "question_vi": "Khi gặp khó khăn gần đây, bạn có cảm thấy khó chia sẻ hoặc thiếu người đồng hành hỗ trợ không?",
        "options": _FIVE_OPTIONS,
    },
]

SCREENING_ITEMS_BY_CODE: Dict[str, Dict[str, Any]] = {
    item["item_code"]: item for item in SCREENING_ITEMS
}


def get_item_option(item_code: str, option_code: str) -> Optional[Dict[str, Any]]:
    """Trả thông tin lựa chọn nếu (item_code, option_code) hợp lệ, ngược lại None."""
    item = SCREENING_ITEMS_BY_CODE.get(item_code)
    if item is None:
        return None
    for opt in item["options"]:
        if opt["option_code"] == option_code:
            return opt
    return None


def default_level_for_score(total_score: int) -> str:
    """Ngưỡng mặc định trong code khi chưa có bản published trong screening_scales."""
    if total_score <= 5:
        return "low"
    if total_score <= 10:
        return "moderate"
    return "elevated"
