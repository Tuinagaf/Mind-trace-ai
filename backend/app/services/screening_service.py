from typing import Dict, Any, Optional

from app.services.questionnaire_registry import (
    DASS21_STRESS_ITEM_IDS,
    PHQ4_ITEM_IDS,
    STANDARD_SCREENING_DISCLAIMER_VI,
)

PHQ9_KEYS = {f"phq9_{i}" for i in range(1, 10)}
GAD7_KEYS = {f"gad7_{i}" for i in range(1, 8)}
PHQ4_KEYS = set(PHQ4_ITEM_IDS)
DASS21_STRESS_KEYS = set(DASS21_STRESS_ITEM_IDS)


def _validate_answers(answers: Dict[str, int], expected_keys: set[str], max_total: int, label: str) -> int:
    if set(answers.keys()) != expected_keys:
        raise ValueError(f"Danh sách câu trả lời {label} không hợp lệ.")
    total = 0
    for key, val in answers.items():
        if isinstance(val, bool) or not isinstance(val, int) or val < 0 or val > 3:
            raise ValueError(f"Giá trị câu {key} phải là số nguyên từ 0 đến 3.")
        total += val
    if total < 0 or total > max_total:
        raise ValueError(f"Điểm {label} phải nằm trong khoảng 0–{max_total}.")
    return total


class ScreeningService:
    @staticmethod
    def evaluate_phq9(answers: Dict[str, int]) -> Dict[str, Any]:
        """Tính tổng điểm PHQ-9 (0–27) và tín hiệu khủng hoảng; không tự đoán mức độ."""
        total_score = _validate_answers(answers, PHQ9_KEYS, 27, "PHQ-9")
        is_crisis_signal = answers.get("phq9_9", 0) > 0
        return {
            "score": total_score,
            "max_score": 27,
            "is_crisis_signal": is_crisis_signal,
        }

    @staticmethod
    def evaluate_gad7(answers: Dict[str, int]) -> Dict[str, Any]:
        """Tính tổng điểm GAD-7 (0–21); không tự đoán mức độ."""
        total_score = _validate_answers(answers, GAD7_KEYS, 21, "GAD-7")
        return {
            "score": total_score,
            "max_score": 21,
            "is_crisis_signal": False,
        }

    @staticmethod
    def evaluate_phq4_quick(
        answers: Dict[str, int],
        safety_item_value: Optional[int] = None,
    ) -> Dict[str, Any]:
        """Đánh giá Sàng lọc nhanh Tầng 1 (PHQ-4 = PHQ-2 + GAD-2) và tính câu trả lời tái sử dụng cho Tầng 2."""
        total_score = _validate_answers(answers, PHQ4_KEYS, 12, "PHQ-4")
        if safety_item_value is not None:
            if isinstance(safety_item_value, bool) or not isinstance(safety_item_value, int) or safety_item_value < 0 or safety_item_value > 3:
                raise ValueError("Giá trị câu hỏi an toàn phải là số nguyên từ 0 đến 3.")

        phq2_score = answers["PHQ2_1"] + answers["PHQ2_2"]
        gad2_score = answers["GAD2_1"] + answers["GAD2_2"]
        is_crisis = bool(safety_item_value is not None and safety_item_value > 0)

        recommended_tier2: list[str] = []
        if phq2_score >= 3:
            recommended_tier2.append("PHQ-9")
        if gad2_score >= 3:
            recommended_tier2.append("GAD-7")

        if total_score <= 2:
            severity_level, severity_label_vi = "normal", "Bình thường"
        elif total_score <= 5:
            severity_level, severity_label_vi = "mild", "Nhẹ"
        elif total_score <= 8:
            severity_level, severity_label_vi = "moderate", "Trung bình"
        else:
            severity_level, severity_label_vi = "severe", "Nặng"

        recommendations_vi: list[str] = []
        if is_crisis:
            recommendations_vi.append(
                "Bạn đã ghi nhận tín hiệu cần hỗ trợ an toàn. Xin ưu tiên liên hệ người thân tin cậy, chuyên gia tâm lý hoặc tổng đài cấp cứu 115."
            )
        if recommended_tier2:
            recommendations_vi.append(
                f"Bạn có thể tiếp tục làm thang sàng lọc Tầng 2 ({', '.join(recommended_tier2)}); các câu đã trả lời sẽ được giữ nguyên."
            )
        else:
            recommendations_vi.append(
                "Duy trì thói quen nghỉ ngơi điều độ, ghi nhận cảm xúc và kiểm tra lại khi cần."
            )

        return {
            "questionnaire_code": "PHQ-4",
            "score": total_score,
            "max_score": 12,
            "phq2_score": phq2_score,
            "gad2_score": gad2_score,
            "severity_level": severity_level,
            "severity_label_vi": severity_label_vi,
            "interpretation_vi": (
                f"Điểm sàng lọc nhanh PHQ-4 là {total_score}/12 (PHQ-2: {phq2_score}/6, GAD-2: {gad2_score}/6) — mức {severity_label_vi.lower()}."
            ),
            "recommendations_vi": recommendations_vi,
            "recommended_tier2": recommended_tier2,
            "reusable_answers": {
                "phq9_1": answers["PHQ2_1"],
                "phq9_2": answers["PHQ2_2"],
                "gad7_1": answers["GAD2_1"],
                "gad7_2": answers["GAD2_2"],
            },
            "is_crisis_signal": is_crisis,
            "disclaimer_vi": STANDARD_SCREENING_DISCLAIMER_VI,
        }

    @staticmethod
    def evaluate_dass21_stress(answers: Dict[str, int]) -> Dict[str, Any]:
        """Đánh giá phân thang Stress của DASS-21 (7 mục 0–3, điểm chuẩn hóa = thô × 2, thang 0–42)."""
        raw_score = _validate_answers(answers, DASS21_STRESS_KEYS, 21, "DASS-21-STRESS")
        doubled_score = raw_score * 2

        if doubled_score <= 14:
            severity_level, severity_label_vi = "normal", "Bình thường"
            recs = ["Mức căng thẳng hiện tại ở ngưỡng bình thường. Tiếp tục duy trì nhịp sinh hoạt cân bằng."]
        elif doubled_score <= 18:
            severity_level, severity_label_vi = "mild", "Nhẹ"
            recs = ["Có dấu hiệu căng thẳng nhẹ. Hãy dành vài phút nghỉ ngắn, hít thở chậm và giảm tải đầu việc không cấp thiết."]
        elif doubled_score <= 25:
            severity_level, severity_label_vi = "moderate", "Trung bình"
            recs = ["Mức căng thẳng ở ngưỡng trung bình. Cân nhắc sắp xếp lại lịch nghỉ ngơi, viết nhật ký giải tỏa hoặc trao đổi với chuyên gia."]
        elif doubled_score <= 33:
            severity_level, severity_label_vi = "severe", "Nặng"
            recs = ["Mức căng thẳng cao. Khuyến khích chủ động kết nối chuyên gia tâm lý để được lắng nghe và đồng hành chuyên sâu."]
        else:
            severity_level, severity_label_vi = "extremely_severe", "Rất nặng"
            recs = ["Mức căng thẳng rất cao. Xin ưu tiên nghỉ ngơi, chia sẻ với người thân tin cậy và đặt lịch tham vấn chuyên gia sớm nhất có thể."]

        return {
            "questionnaire_code": "DASS-21-STRESS",
            "raw_score": raw_score,
            "score": doubled_score,
            "max_score": 42,
            "severity_level": severity_level,
            "severity_label_vi": severity_label_vi,
            "interpretation_vi": (
                f"Điểm căng thẳng DASS-21 Stress chuẩn hóa là {doubled_score}/42 (điểm thô {raw_score}/21) — mức {severity_label_vi.lower()}."
            ),
            "recommendations_vi": recs,
            "is_crisis_signal": False,
            "disclaimer_vi": STANDARD_SCREENING_DISCLAIMER_VI,
        }
