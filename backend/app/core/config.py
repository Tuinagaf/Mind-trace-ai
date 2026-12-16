import json
from typing import Annotated, Any, List
from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Mind Trace AI"
    ENV: str = "development"  # "development", "staging", "production"
    API_V1_STR: str = "/api/v1"
    MIN_SUPPORTED_VERSION: str = "1.0.0"
    CONFIG_VERSION: str = "2026-11-21"
    HOTLINES_VERIFIED: bool = False
    HOTLINES_VERIFIED_SOURCE: str = ""
    HOTLINES_VERIFIED_ON: str = ""
    ALLOW_UNVERIFIED_HOTLINES: bool = False
    ALLOW_UNVERIFIED_HOTLINES_UNTIL: str = ""
    EMERGENCY_FALLBACK_HOTLINE: dict[str, str] = {"label_vi": "Cấp cứu", "number": "115"}
    SECRET_KEY: str = "mind-trace-ai-dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30  # RULE 6.4.2 & API_CONTRACT 1.2
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Privacy & Encryption (must be injected via env/secret manager in production)
    FIELD_ENCRYPTION_KEY: str = ""
    BLIND_INDEX_KEY: str = ""
    ANALYTICS_SECRET: str = ""
    CURSOR_SIGNING_KEY: str = ""
    AUDIT_HASH_KEY: str = ""
    COMMUNITY_HMAC_KEY: str = ""
    COMMUNITY_UPLOAD_DIR: str = "/tmp/mind_trace_community_uploads"
    EXPERT_EVIDENCE_DIR: str = "/tmp/mind_trace_expert_evidence"
    IMAGE_STORAGE: str = "local"
    CLOUDINARY_CLOUD_NAME: str = ""
    CLOUDINARY_API_KEY: str = ""
    CLOUDINARY_API_SECRET: str = ""
    CLOUDINARY_FOLDER: str = "AI_MIND_TRACE"

    # Database
    DATABASE_URL: str = "sqlite:///./mind_trace.db"
    ANALYTICS_DB_PATH: str = ""
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "mind_trace_ai"

    # Redis & Rate Limiting
    REDIS_URL: str = ""
    TRUSTED_PROXY_IPS: Annotated[List[str], NoDecode] = []

    @field_validator("TRUSTED_PROXY_IPS", mode="before")
    @classmethod
    def parse_trusted_proxy_ips(cls, v: Any) -> List[str]:
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                return [str(x).strip() for x in json.loads(stripped) if str(x).strip()]
            return [ip.strip() for ip in stripped.split(",") if ip.strip()]
        if isinstance(v, list):
            return [str(ip).strip() for ip in v if str(ip).strip()]
        return []

    # CORS (comma-separated in env, e.g. "http://localhost:3000,https://app.example.com")
    BACKEND_CORS_ORIGINS: Annotated[List[str], NoDecode] = [
        "http://localhost:3000",
    ]

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, v: Any) -> List[str]:
        if isinstance(v, str):
            stripped = v.strip()
            if not stripped:
                return []
            if stripped.startswith("["):
                return [str(x).strip() for x in json.loads(stripped) if str(x).strip()]
            return [origin.strip() for origin in stripped.split(",") if origin.strip()]
        if isinstance(v, list):
            return [str(origin).strip() for origin in v if str(origin).strip()]
        return ["http://localhost:3000"]

    # AI Service Settings
    AI_PROVIDER: str = "mock"  # "mock", "gemini"
    AI_API_KEY: str = ""
    AI_MODEL_NAME: str = "gemini-3.5-flash-lite"
    AI_STRESS_SCORING_ENABLED: bool = False
    GEMINI_ENABLED: bool = False
    LOCAL_SUMMARY_UPLOAD_ENABLED: bool = False
    GEMINI_API_KEY: str = ""
    GEMINI_API_KEYS: str = ""  # Comma-separated list of Gemini API keys for 429 rotation
    GEMINI_KEY_COOLDOWN_SECONDS: int = 60
    GEMINI_API_BASE_URL: str = "https://generativelanguage.googleapis.com/v1beta"
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_D04_APPROVED: bool = False
    GEMINI_CONNECT_TIMEOUT: float = 5.0
    GEMINI_READ_TIMEOUT: float = 10.0
    GEMINI_MAX_OUTPUT_TOKENS: int = 512
    CHAT_CONTEXT_TOKEN_BUDGET: int = 3000

    def get_gemini_api_keys(self) -> List[str]:
        """Trả danh sách khóa Gemini đã chuẩn hóa (ưu tiên GEMINI_API_KEYS, bổ sung GEMINI_API_KEY nếu có)."""
        keys: List[str] = []
        raw_list = (self.GEMINI_API_KEYS or "").split(",")
        for item in raw_list:
            k = item.strip()
            if k and k not in keys:
                keys.append(k)
        single = (self.GEMINI_API_KEY or "").strip()
        if single and single not in keys:
            keys.append(single)
        return keys
    AI_GATEWAY_MAX_CONTEXT_RECORDS: int = 5
    AI_GATEWAY_CONTEXT_WINDOW_DAYS: int = 14

    # Emergency Hotline Settings (D-05: provisional, pending official verification)
    EMERGENCY_AMBULANCE_PHONE: str = "115"

    # SePay Bank Transfer Webhook Integration (ready for production)
    SEPAY_WEBHOOK_API_KEY: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=True,
        extra="allow",
    )


settings = Settings()
