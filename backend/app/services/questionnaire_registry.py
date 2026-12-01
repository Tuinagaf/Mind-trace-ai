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

DASS21_DEPRESSION_ITEM_IDS = (
    "DASS_03",
    "DASS_05",
    "DASS_10",
    "DASS_13",
    "DASS_16",
    "DASS_17",
    "DASS_21",
)

DASS21_ANXIETY_ITEM_IDS = (
    "DASS_02",
    "DASS_04",
    "DASS_07",
    "DASS_09",
    "DASS_15",
    "DASS_19",
    "DASS_20",
)

DASS21_ALL_ITEM_IDS = tuple(f"DASS_{i:02d}" for i in range(1, 22))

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
    "DASS-21": {
        "code": "DASS-21",
        "tier": 2,
        "recall_period": "1 tuần qua",
        "title": "Thang đo đầy đủ DASS-21 (Trầm cảm, Lo âu & Căng thẳng)",
        "description": (
            "Gồm 21 câu đánh giá đồng thời 3 phân thang Trầm cảm (7 câu), Lo âu (7 câu) và Căng thẳng (7 câu) "
            "trong 7 ngày qua theo chuẩn Lovibond (điểm mỗi phân thang = tổng điểm thô × 2, thang 0–42)."
        ),
        "disclaimer": STANDARD_SCREENING_DISCLAIMER_VI,
        "estimated_minutes": 5,
        "options": DASS21_OPTIONS_VI,
        "questions": [
            {"id": "DASS_01", "order": 1, "subscale": "stress", "text": "Tôi thấy khó mà thoải mái được (khó thư giãn/thả lỏng)."},
            {"id": "DASS_02", "order": 2, "subscale": "anxiety", "text": "Tôi bị khô miệng."},
            {"id": "DASS_03", "order": 3, "subscale": "depression", "text": "Tôi dường như chẳng có chút cảm xúc tích cực nào cả."},
            {"id": "DASS_04", "order": 4, "subscale": "anxiety", "text": "Tôi bị rối loạn nhịp thở (thở gấp, khó thở dù không gắng sức)."},
            {"id": "DASS_05", "order": 5, "subscale": "depression", "text": "Tôi thấy khó bắt tay vào công việc."},
            {"id": "DASS_06", "order": 6, "subscale": "stress", "text": "Tôi có xu hướng phản ứng thái quá với các tình huống."},
            {"id": "DASS_07", "order": 7, "subscale": "anxiety", "text": "Tôi bị run rẩy (ví dụ: ở tay)."},
            {"id": "DASS_08", "order": 8, "subscale": "stress", "text": "Tôi cảm thấy mình tiêu tốn nhiều năng lượng vì căng thẳng thần kinh."},
            {"id": "DASS_09", "order": 9, "subscale": "anxiety", "text": "Tôi lo lắng về những tình huống khiến tôi hoảng sợ hoặc tự làm bẽ mặt mình."},
            {"id": "DASS_10", "order": 10, "subscale": "depression", "text": "Tôi thấy mình chẳng có gì để mong đợi cả."},
            {"id": "DASS_11", "order": 11, "subscale": "stress", "text": "Tôi thấy bản thân dễ bị kích động, bồn chồn."},
            {"id": "DASS_12", "order": 12, "subscale": "stress", "text": "Tôi thấy khó thư giãn, thả lỏng tinh thần."},
            {"id": "DASS_13", "order": 13, "subscale": "depression", "text": "Tôi cảm thấy chán nản, thất vọng."},
            {"id": "DASS_14", "order": 14, "subscale": "stress", "text": "Tôi không thể chịu đựng được bất cứ điều gì cản trở việc mình đang làm."},
            {"id": "DASS_15", "order": 15, "subscale": "anxiety", "text": "Tôi thấy mình gần như hoảng loạn."},
            {"id": "DASS_16", "order": 16, "subscale": "depression", "text": "Tôi không thấy hăng hái với bất cứ việc gì nữa."},
            {"id": "DASS_17", "order": 17, "subscale": "depression", "text": "Tôi cảm thấy mình chẳng đáng làm người / thiếu giá trị."},
            {"id": "DASS_18", "order": 18, "subscale": "stress", "text": "Tôi cảm thấy mình khá nhạy cảm, dễ phật ý."},
            {"id": "DASS_19", "order": 19, "subscale": "anxiety", "text": "Tôi cảm nhận rõ nhịp tim của mình dù không hoạt động thể lực (tim đập nhanh, bỏ nhịp)."},
            {"id": "DASS_20", "order": 20, "subscale": "anxiety", "text": "Tôi thấy sợ hãi vô cớ."},
            {"id": "DASS_21", "order": 21, "subscale": "depression", "text": "Tôi thấy cuộc sống vô nghĩa."},
        ],
    },
}
