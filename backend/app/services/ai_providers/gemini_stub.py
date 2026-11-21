"""Stub cho provider Gemini — chưa triển khai trong giai đoạn này."""

from typing import List


class GeminiStubProvider:
    name: str = "gemini"

    def __init__(self, *, gemini_enabled: bool = False) -> None:
        if not gemini_enabled:
            raise RuntimeError(
                "Cấu hình không hợp lệ: AI_PROVIDER=gemini yêu cầu GEMINI_ENABLED=true."
            )

    def generate(self, *, task_type: str, prompt: str, context: List[str]) -> str:
        raise NotImplementedError("Gemini provider chưa được triển khai (Phase 2 stub).")
