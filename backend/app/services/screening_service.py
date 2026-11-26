from typing import Dict, Any

PHQ9_KEYS = {f"phq9_{i}" for i in range(1, 10)}
GAD7_KEYS = {f"gad7_{i}" for i in range(1, 8)}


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
