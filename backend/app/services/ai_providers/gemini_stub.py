"""Gemini REST provider qua httpx (không dùng SDK google-genai)."""

from typing import Any, List, Optional

import httpx

from app.core.config import settings
from app.services.ai_provider import GeminiKeyPool, get_shared_gemini_key_pool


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

        if api_key is not None:
            cleaned_key = api_key.strip()
            self._api_keys: List[str] = [cleaned_key] if cleaned_key else []
            self._pool = GeminiKeyPool(
                self._api_keys,
                cooldown_seconds=settings.GEMINI_KEY_COOLDOWN_SECONDS,
            )
        else:
            self._api_keys = list(settings.get_gemini_api_keys())
            self._pool = get_shared_gemini_key_pool(
                self._api_keys,
                cooldown_seconds=settings.GEMINI_KEY_COOLDOWN_SECONDS,
            )
        self._api_key = self._api_keys[0] if self._api_keys else ""
        self._base_url = (
            (settings.GEMINI_API_BASE_URL or "https://generativelanguage.googleapis.com/v1beta")
            .strip()
            .rstrip("/")
        )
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
        if not self._api_keys:
            raise GeminiProviderError("Thiếu cấu hình khóa API Gemini.")

        candidates = self._pool.available_candidates()
        if not candidates:
            raise GeminiProviderError(
                "Nhà cung cấp AI tạm hết hạn mức.",
                status_code=429,
                is_quota=True,
            )

        url = f"{self._base_url}/models/{self.model}:generateContent"
        parts: List[dict[str, str]] = [{"text": item} for item in context if item]
        parts.append({"text": prompt})
        gen_config: dict[str, Any] = {"maxOutputTokens": self.max_output_tokens}
        if "2.5-flash" in self.model.lower() and "lite" not in self.model.lower():
            gen_config["thinkingConfig"] = {"thinkingBudget": 0}
        body: dict[str, Any] = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": gen_config,
        }

        last_error: Optional[GeminiProviderError] = None
        for idx, key in candidates:
            headers = {
                "x-goog-api-key": key,
                "Content-Type": "application/json",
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
                last_error = GeminiProviderError("Lỗi kết nối tới nhà cung cấp AI.")
                if len(candidates) > 1:
                    continue
                raise last_error from exc

            if response.status_code == 429:
                self._pool.mark_rate_limited(idx)
                last_error = GeminiProviderError(
                    "Nhà cung cấp AI tạm hết hạn mức.",
                    status_code=429,
                    is_quota=True,
                )
                continue
            if response.status_code in (401, 403):
                self._pool.mark_rate_limited(
                    idx,
                    cooldown_seconds=max(self._pool._cooldown_seconds, 1800),
                )
                last_error = GeminiProviderError(
                    "Nhà cung cấp AI trả về lỗi.",
                    status_code=response.status_code,
                )
                continue
            if response.status_code in (500, 502, 503, 504) and len(candidates) > 1:
                last_error = GeminiProviderError(
                    "Nhà cung cấp AI trả về lỗi.",
                    status_code=response.status_code,
                )
                continue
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
                self._pool.mark_success(idx)
                return text
            except (ValueError, KeyError, IndexError, TypeError) as exc:
                raise GeminiProviderError("Phản hồi từ nhà cung cấp AI không hợp lệ.") from exc

        if last_error is not None:
            raise last_error
        raise GeminiProviderError(
            "Nhà cung cấp AI tạm hết hạn mức.",
            status_code=429,
            is_quota=True,
        )
