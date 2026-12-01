"""Standardized Vietnamese registry for Tier-1 Quick Screening (PHQ-4) and DASS-21 Stress Subscale."""

from __future__ import annotations

from typing import Any, Dict, List

STANDARD_SCREENING_DISCLAIMER_VI = (
    "Kết quả chỉ có giá trị tham khảo và sàng lọc, không phải chẩn đoán y khoa "
    "và không thay thế thăm khám của bác sĩ hoặc chuyên gia tâm lý."
)

PHQ_GAD_OPTIONS_VI: List[Dict[str, Any]] = [
    {"value": 0, "label": "Không bao giờ"},
    {"value": 1, "label": "Vài ngày"},
    {"value": 2, "label": "Hơn một nửa số ngày"},
    {"value": 3, "label": "Gần như mỗi ngày"},
]

DASS21_OPTIONS_VI: List[Dict[str, Any]] = [
    {"value": 0, "label": "Không đúng với tôi chút nào cả"},
    {"value": 1, "label": "Đúng với tôi phần nào, hoặc thỉnh thoảng mới đúng"},
    {"value": 2, "label": "Đúng với tôi phần nhiều, hoặc phần lớn thời gian là đúng"},
    {"value": 3, "label": "Hoàn toàn đúng với tôi, hoặc hầu hết thời gian là đúng"},
]

PHQ4_ITEM_IDS = ("PHQ2_1", "PHQ2_2", "GAD2_1", "GAD2_2")

DASS21_STRESS_ITEM_IDS = (
    "DASS_01",
    "DASS_06",
    "DASS_08",
    "DASS_11",
    "DASS_12",
    "DASS_14",
    "DASS_18",
)

SCREENING_V2_SCALES: Dict[str, Dict[str, Any]] = {
    "PHQ-4": {
        "code": "PHQ-4",
        "tier": 1,
        "recall_period": "2 tuần qua",
        "title": "Sàng lọc nhanh Tầng 1 — PHQ-4 & Kiểm tra An toàn",
        "description": (
            "Gồm 4 câu sàng lọc nhanh trầm cảm (PHQ-2) và lo âu (GAD-2) trong 2 tuần qua, "
            "kèm 1 câu hỏi an toàn tách riêng (không cộng vào điểm PHQ-4)."
        ),
        "disclaimer": STANDARD_SCREENING_DISCLAIMER_VI,
        "estimated_minutes": 1,
        "options": PHQ_GAD_OPTIONS_VI,
        "questions": [
            {
                "id": "PHQ2_1",
                "subscale": "PHQ-2",
                "order": 1,
                "maps_to": "phq9_1",
                "text": "Ít hứng thú hoặc ít cảm thấy vui vẻ khi làm các công việc hằng ngày.",
            },
            {
                "id": "PHQ2_2",
                "subscale": "PHQ-2",
                "order": 2,
                "maps_to": "phq9_2",
                "text": "Cảm thấy buồn bã, chán nản hoặc tuyệt vọng.",
            },
            {
                "id": "GAD2_1",
                "subscale": "GAD-2",
                "order": 3,
                "maps_to": "gad7_1",
                "text": "Cảm thấy lo lắng, bồn chồn hoặc căng thẳng quá mức.",
            },
            {
                "id": "GAD2_2",
                "subscale": "GAD-2",
                "order": 4,
                "maps_to": "gad7_2",
                "text": "Không thể dừng lại hoặc không kiểm soát được sự lo lắng.",
            },
        ],
        "safety_item": {
            "id": "SAFETY_1",
            "included_in_total_score": False,
            "text": "Có suy nghĩ rằng thà chết đi còn hơn hoặc muốn tự làm tổn thương bản thân theo một cách nào đó.",
        },
    },
    "DASS-21-STRESS": {
        "code": "DASS-21-STRESS",
        "tier": 2,
        "recall_period": "1 tuần qua",
        "title": "Thang đo Căng thẳng — DASS-21 (Phân thang Stress)",
        "description": (
            "Gồm 7 câu đánh giá mức độ căng thẳng thần kinh, dễ kích động và khó thư giãn trong 7 ngày qua "
            "(điểm chuẩn hóa = tổng điểm thô × 2, thang 0–42)."
        ),
        "disclaimer": STANDARD_SCREENING_DISCLAIMER_VI,
        "estimated_minutes": 2,
        "options": DASS21_OPTIONS_VI,
        "questions": [
            {"id": "DASS_01", "order": 1, "text": "Tôi thấy khó mà thoải mái được (khó thư giãn/thả lỏng)."},
            {"id": "DASS_06", "order": 2, "text": "Tôi có xu hướng phản ứng thái quá với các tình huống."},
            {"id": "DASS_08", "order": 3, "text": "Tôi cảm thấy mình tiêu tốn nhiều năng lượng vì căng thẳng thần kinh."},
            {"id": "DASS_11", "order": 4, "text": "Tôi thấy bản thân dễ bị kích động, bồn chồn."},
            {"id": "DASS_12", "order": 5, "text": "Tôi thấy khó thư giãn, thả lỏng tinh thần."},
            {"id": "DASS_14", "order": 6, "text": "Tôi không thể chịu đựng được bất cứ điều gì cản trở việc mình đang làm."},
            {"id": "DASS_18", "order": 7, "text": "Tôi cảm thấy mình khá nhạy cảm, dễ phật ý."},
        ],
    },
}
