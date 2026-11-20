from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Mind Trace AI"
    ENV: str = "development"  # "development", "staging", "production"
    API_V1_STR: str = "/api/v1"
    MIN_SUPPORTED_VERSION: str = "1.0.0"
    SECRET_KEY: str = "mind-trace-ai-dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30  # RULE 6.4.2 & API_CONTRACT 1.2
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Privacy & Encryption (must be injected via env/secret manager in production)
    FIELD_ENCRYPTION_KEY: str = ""
    BLIND_INDEX_KEY: str = ""
    ANALYTICS_SECRET: str = ""
    CURSOR_SIGNING_KEY: str = ""

    # Database
    DATABASE_URL: str = "sqlite:///./mind_trace.db"
    POSTGRES_SERVER: str = "localhost"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_DB: str = "mind_trace_ai"

    # CORS
    BACKEND_CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8000",
        "http://127.0.0.1:8000",
    ]

    # AI Service Settings
    AI_PROVIDER: str = "mock"  # "mock", "gemini"
    AI_API_KEY: str = ""
    AI_MODEL_NAME: str = "gemini-1.5-flash"

    # Emergency Hotline Settings (D-05: provisional, pending official verification)
    CRISIS_HOTLINE_PHONE: str = "1900 599 930"
    EMERGENCY_AMBULANCE_PHONE: str = "115"

    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=True,
        extra="allow",
    )


settings = Settings()
