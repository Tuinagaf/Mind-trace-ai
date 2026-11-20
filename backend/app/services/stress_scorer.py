from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Optional, Sequence


@dataclass(frozen=True)
class StressScoreResult:
    score_1_5: Optional[int]
    confidence: float
    label: str
    model_version: str
    prompt_version: str


class StressScorer(ABC):
    """Interface ước tính mức độ căng thẳng từ tin nhắn trò chuyện."""

    @abstractmethod
    def score_messages(self, messages: Sequence[str], phase: str) -> StressScoreResult:
        raise NotImplementedError


def privacy_gateway(messages: Sequence[str], phase: str) -> StressScoreResult:
    """Stub cổng quyền riêng tư cho AI thật — chỉ mở khóa ở Phase 2."""
    raise NotImplementedError(
        "privacy_gateway chưa hỗ trợ gọi AI thật trong Phase 1B-iii; cần hoàn tất Phase 2."
    )


class MockStressScorer(StressScorer):
    """Scorer giả lập phục vụ kiểm thử khung ước tính căng thẳng (không gọi Gemini SDK)."""

    def __init__(
        self,
        *,
        before_score: int = 4,
        after_score: int = 2,
        confidence: float = 0.85,
        label: str = "moderate_strain",
        model_version: str = "mock-v1",
        prompt_version: str = "p1b3-v1",
        use_privacy_gateway: bool = False,
    ) -> None:
        self.before_score = before_score
        self.after_score = after_score
        self.confidence = confidence
        self.label = label
        self.model_version = model_version
        self.prompt_version = prompt_version
        self.use_privacy_gateway = use_privacy_gateway

    def score_messages(self, messages: Sequence[str], phase: str) -> StressScoreResult:
        if self.use_privacy_gateway:
            return privacy_gateway(messages, phase)
        score = self.before_score if phase == "before" else self.after_score
        return StressScoreResult(
            score_1_5=score,
            confidence=self.confidence,
            label=self.label,
            model_version=self.model_version,
            prompt_version=self.prompt_version,
        )
