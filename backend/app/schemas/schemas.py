from typing import List, Optional, Dict, Any
from pydantic import BaseModel, EmailStr, Field, ConfigDict, field_validator
from datetime import datetime


# Auth Schemas
class UserCreate(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8)
    full_name: str

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email_whitespace(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v


class UserLogin(BaseModel):
    email: EmailStr
    password: str

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email_whitespace(cls, v: Any) -> Any:
        return v.strip() if isinstance(v, str) else v


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    full_name: str
    role: str
    avatar_url: Optional[str] = None
    is_verified: bool = False
    created_at: datetime


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 1800
    refresh_token: Optional[str] = None
    user: UserOut


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: str = Field(..., min_length=1)


class LogoutRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refresh_token: str = Field(..., min_length=1)


class RefreshResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = 1800
    refresh_token: Optional[str] = None


# Screening Schemas
class QuestionnaireSubmit(BaseModel):
    answers: Dict[str, int]  # question_id -> score (0-3)


class ScreeningResultOut(BaseModel):
    id: str
    questionnaire_code: str
    score: int
    max_score: int
    severity_level: str
    severity_label_vi: str
    interpretation_vi: str
    recommendations_vi: List[str]
    is_crisis_signal: bool
    scale_version_id: Optional[str] = None
    created_at: datetime


# AI Emotion Schemas
class EmotionItem(BaseModel):
    name: str
    confidence: float


class EmotionAnalysisRequest(BaseModel):
    text: str = Field(..., min_length=2)


class EmotionAnalysisResponse(BaseModel):
    sentiment: str
    emotions: List[EmotionItem]
    topics: List[str]
    stress_signals: List[str]
    summary: str
    supportive_response: str
    disclaimer: str
    is_mock: bool = False


class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    conversation_id: Optional[str] = None


class AIChatResponse(BaseModel):
    reply: str
    conversation_id: str
    is_crisis_signal: bool = False
    emergency_contacts: Optional[Dict[str, str]] = None


# Journal Schemas
class JournalCreate(BaseModel):
    title: str
    content: str
    mood_score: int = Field(default=3, ge=1, le=5)
    mood_tag: str = "Bình thường"
    tags: List[str] = []
    is_private: bool = True


class JournalUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    mood_score: Optional[int] = None
    mood_tag: Optional[str] = None
    tags: Optional[List[str]] = None


class JournalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    title: str
    content: str
    mood_score: int
    mood_tag: str
    tags: List[str]
    is_private: bool
    created_at: datetime
    updated_at: datetime


# Check-in Schemas
class EmotionCheckinCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mood_score: int = Field(..., ge=1, le=5)
    mood_label: str
    energy_level: int = Field(default=3, ge=1, le=5)
    stress_level: Optional[int] = Field(default=None, ge=1, le=5)
    note: Optional[str] = None
    tags: List[str] = []


class EmotionCheckinOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    mood_score: int
    mood_label: str
    energy_level: int
    stress_level: Optional[int] = None
    slot_label: str = "other"
    note: Optional[str] = None
    created_at: datetime


# Community Schemas
class CommunityPostCreate(BaseModel):
    title: str
    topic_code: str
    content: str
    tags: List[str] = []
    is_anonymous: bool = True
    reply_intent: Optional[str] = None

    @field_validator("title")
    @classmethod
    def _validate_title(cls, v: str) -> str:
        s = (v or "").strip()
        if not s or len(s) > 120:
            raise ValueError("Tiêu đề phải có độ dài từ 1 đến 120 ký tự.")
        return s

    @field_validator("content")
    @classmethod
    def _validate_content(cls, v: str) -> str:
        s = (v or "").strip()
        if not s or len(s) > 5000:
            raise ValueError("Nội dung phải có độ dài từ 1 đến 5000 ký tự.")
        return s

    @field_validator("topic_code")
    @classmethod
    def _validate_topic_code(cls, v: str) -> str:
        from app.core.community_topics import COMMUNITY_TOPICS

        s = (v or "").strip()
        if s not in COMMUNITY_TOPICS:
            raise ValueError("Mã chủ đề cộng đồng không hợp lệ.")
        return s

    @field_validator("reply_intent")
    @classmethod
    def _validate_reply_intent(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        from app.core.community_topics import REPLY_INTENTS

        s = v.strip()
        if not s:
            return None
        if s not in REPLY_INTENTS:
            raise ValueError("reply_intent không hợp lệ.")
        return s


class CommunityPostOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    author_profile_id: Optional[str] = None
    author_name: str
    author_avatar_url: Optional[str] = None
    author_role: Optional[str] = None
    author_professional_id: Optional[str] = None
    author_attribution: Optional[str] = None
    is_anonymous: bool
    title: str
    topic_code: Optional[str] = None
    reply_intent: Optional[str] = None
    image_url: Optional[str] = None
    image_urls: List[str] = Field(default_factory=list)
    content: str
    tags: List[str]
    likes_count: int
    reaction_counts: Dict[str, int] = Field(default_factory=lambda: {"empathy": 0, "listen": 0, "encourage": 0})
    comments_count: int
    approval_status: str = "approved"
    ai_safety_status: Optional[str] = None
    created_at: datetime
    anonymous_label: Optional[str] = None
    content_warning: bool = False
    support: Optional[dict] = None


class CommentCreate(BaseModel):
    content: str
    is_anonymous: bool = False
    parent_id: Optional[str] = None


class ReactionToggleRequest(BaseModel):
    kind: str


class ReportCreate(BaseModel):
    reason: str
    details: Optional[str] = None


# Professional & Appointment Schemas
class AppointmentCreate(BaseModel):
    professional_id: str
    scheduled_time: str
    format: str = "online_video"
    notes: Optional[str] = None


class AppointmentOut(BaseModel):
    id: str
    professional_id: str
    professional_name: str
    scheduled_time: str
    format: str
    status: str
    notes: Optional[str] = None
    created_at: datetime


# Tarot Schemas
class TarotReadingRequest(BaseModel):
    reading_type: str = "daily"  # daily, single, three
    question: Optional[str] = None


class TarotReadingResponse(BaseModel):
    id: str
    reading_type: str
    cards: List[Dict[str, Any]]
    reflection_guidance: str
    disclaimer: str
    created_at: datetime


# Numerology Schemas
class NumerologyCalculateRequest(BaseModel):
    birth_date: str
    full_name: Optional[str] = None


class NumerologyCalculateResponse(BaseModel):
    birth_date: str
    full_name: Optional[str]
    life_path_number: int
    life_path_meaning_vi: str
    strengths_vi: List[str]
    growth_areas_vi: List[str]
    reflection_questions_vi: List[str]
    disclaimer: str
