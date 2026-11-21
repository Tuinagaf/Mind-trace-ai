"""Interface cho các AI provider phía sau privacy_gateway."""

from typing import List, Protocol


class AIProvider(Protocol):
    name: str

    def generate(self, *, task_type: str, prompt: str, context: List[str]) -> str:
        """Sinh phản hồi từ prompt và ngữ cảnh đã được ẩn định danh."""
        ...
