"""Factory chọn AI provider theo cấu hình (mặc định: mock)."""

from typing import Optional

from app.core.config import settings
from app.services.ai_providers.base import AIProvider
from app.services.ai_providers.gemini_stub import (
    GeminiProviderError,
    GeminiRestProvider,
    GeminiStubProvider,
)
from app.services.ai_providers.mock import MockAIProvider


def create_ai_provider(
    *,
    ai_provider: str = "mock",
    gemini_enabled: bool = False,
    d04_approved: Optional[bool] = None,
) -> AIProvider:
    normalized = (ai_provider or "mock").strip().lower()
    if normalized == "mock":
        return MockAIProvider()
    if normalized == "gemini":
        approved = settings.GEMINI_D04_APPROVED if d04_approved is None else d04_approved
        return GeminiRestProvider(
            gemini_enabled=gemini_enabled,
            d04_approved=approved,
        )
    raise RuntimeError(f"AI_PROVIDER không được hỗ trợ: {normalized}")


__all__ = [
    "AIProvider",
    "GeminiProviderError",
    "GeminiRestProvider",
    "GeminiStubProvider",
    "MockAIProvider",
    "create_ai_provider",
]
