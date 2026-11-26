from typing import Dict, Any


class ScreeningService:
    @staticmethod
    def evaluate_phq9(answers: Dict[str, int]) -> Dict[str, Any]:
        """Tính tổng điểm PHQ-9 (0–27) và tín hiệu khủng hoảng; không tự đoán mức độ."""
        total_score = sum(answers.values())
        if total_score < 0 or total_score > 27:
            raise ValueError("Điểm PHQ-9 phải nằm trong khoảng 0–27.")
        is_crisis_signal = answers.get("phq9_9", 0) > 0 or any(
            v > 0 for k, v in answers.items() if str(k).endswith("_9") or str(k).endswith("-9") or "252e1c97" in str(k)
        )
        return {
            "score": total_score,
            "max_score": 27,
            "is_crisis_signal": is_crisis_signal,
        }

    @staticmethod
    def evaluate_gad7(answers: Dict[str, int]) -> Dict[str, Any]:
        """Tính tổng điểm GAD-7 (0–21); không tự đoán mức độ."""
        total_score = sum(answers.values())
        if total_score < 0 or total_score > 21:
            raise ValueError("Điểm GAD-7 phải nằm trong khoảng 0–21.")
        return {
            "score": total_score,
            "max_score": 21,
            "is_crisis_signal": False,
        }
