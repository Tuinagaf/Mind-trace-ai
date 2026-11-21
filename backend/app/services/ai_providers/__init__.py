"""Factory chọn AI provider theo cấu hình (mặc định: mock)."""

from app.services.ai_providers.base import AIProvider
from app.services.ai_providers.gemini_stub import GeminiStubProvider
from app.services.ai_providers.mock import MockAIProvider


def create_ai_provider(*, ai_provider: str = "mock", gemini_enabled: bool = False) -> AIProvider:
    normalized = (ai_provider or "mock").strip().lower()
    if normalized == "mock":
        return MockAIProvider()
    if normalized == "gemini":
        return GeminiStubProvider(gemini_enabled=gemini_enabled)
    raise RuntimeError(f"AI_PROVIDER không được hỗ trợ: {normalized}")


__all__ = [
    "AIProvider",
    "GeminiStubProvider",
    "MockAIProvider",
    "create_ai_provider",
]
