"""Gemini REST provider qua httpx (không dùng SDK google-genai)."""

from typing import Any, List, Optional

import httpx

from app.core.config import settings


class GeminiProviderError(Exception):
    """Lỗi nội bộ khi gọi Gemini REST API (không chứa khóa hay lỗi thô)."""

    def __init__(
        self,
        message: str,
        *,
        status_code: Optional[int] = None,
        is_quota: bool = False,
    ) -> None:
        self.status_code = status_code
        self.is_quota = is_quota
        super().__init__(message)


class GeminiStubProvider:
    """Stub giữ tương thích ngược cho kiểm tra cờ GEMINI_ENABLED=false."""

    name: str = "gemini"

    def __init__(self, *, gemini_enabled: bool = False) -> None:
        if not gemini_enabled:
            raise RuntimeError(
                "Cấu hình không hợp lệ: AI_PROVIDER=gemini yêu cầu GEMINI_ENABLED=true."
            )

    def generate(self, *, task_type: str, prompt: str, context: List[str]) -> str:
        raise NotImplementedError("Gemini provider chưa được bật.")


class GeminiRestProvider:
    """Provider gọi trực tiếp Gemini REST generateContent qua httpx (tắt retry)."""

    name: str = "gemini"

    def __init__(
        self,
        *,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        gemini_enabled: Optional[bool] = None,
        d04_approved: Optional[bool] = None,
        connect_timeout: Optional[float] = None,
        read_timeout: Optional[float] = None,
        max_output_tokens: Optional[int] = None,
        transport: Optional[httpx.BaseTransport] = None,
        client: Optional[httpx.Client] = None,
    ) -> None:
        enabled = settings.GEMINI_ENABLED if gemini_enabled is None else gemini_enabled
        if not enabled:
            raise RuntimeError(
                "Cấu hình không hợp lệ: AI_PROVIDER=gemini yêu cầu GEMINI_ENABLED=true."
            )
        approved = settings.GEMINI_D04_APPROVED if d04_approved is None else d04_approved
        if not approved:
            raise RuntimeError(
                "Cấu hình không hợp lệ: yêu cầu xác nhận D-04 (GEMINI_D04_APPROVED=true)."
            )

        self._api_key = (settings.GEMINI_API_KEY if api_key is None else api_key).strip()
        self.model = (settings.GEMINI_MODEL if model is None else model).strip() or "gemini-1.5-flash"
        c_timeout = float(
            settings.GEMINI_CONNECT_TIMEOUT if connect_timeout is None else connect_timeout
        )
        r_timeout = float(
            settings.GEMINI_READ_TIMEOUT if read_timeout is None else read_timeout
        )
        self.timeout = httpx.Timeout(
            connect=c_timeout,
            read=r_timeout,
            write=r_timeout,
            pool=c_timeout,
        )
        self.max_output_tokens = int(
            settings.GEMINI_MAX_OUTPUT_TOKENS if max_output_tokens is None else max_output_tokens
        )
        self._transport = transport
        self._client = client

    def generate(self, *, task_type: str, prompt: str, context: List[str]) -> str:
        if not self._api_key:
            raise GeminiProviderError("Thiếu cấu hình khóa API Gemini.")

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
        }
        parts: List[dict[str, str]] = [{"text": item} for item in context if item]
        parts.append({"text": prompt})
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"maxOutputTokens": self.max_output_tokens},
        }

        try:
            if self._client is not None:
                response = self._client.post(url, headers=headers, json=body)
            else:
                with httpx.Client(
                    timeout=self.timeout,
                    follow_redirects=False,
                    transport=self._transport,
                ) as client:
                    response = client.post(url, headers=headers, json=body)
        except (httpx.TimeoutException, httpx.HTTPError) as exc:
            raise GeminiProviderError("Lỗi kết nối tới nhà cung cấp AI.") from exc

        if response.status_code == 429:
            raise GeminiProviderError(
                "Nhà cung cấp AI tạm hết hạn mức.",
                status_code=429,
                is_quota=True,
            )
        if response.status_code >= 400:
            raise GeminiProviderError(
                "Nhà cung cấp AI trả về lỗi.",
                status_code=response.status_code,
            )

        try:
            data = response.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            if not isinstance(text, str) or not text.strip():
                raise ValueError("Empty candidate text")
            return text
        except (ValueError, KeyError, IndexError, TypeError) as exc:
            raise GeminiProviderError("Phản hồi từ nhà cung cấp AI không hợp lệ.") from exc
