"""Pydantic DTOs cho nhóm Quyền riêng tư & Consent (API_CONTRACT mục 4)."""

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict


class ConsentItemOut(BaseModel):
    accepted: bool
    policy_version: str
    updated_at: datetime


class ConsentSettingItemOut(BaseModel):
    key: str
    granted: bool
    granted_at: Optional[datetime] = None
    revoked_at: Optional[datetime] = None
    version: str


class ConsentSettingUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    granted: bool
    version: Optional[str] = None


class ConsentsDataOut(BaseModel):
    service: ConsentItemOut
    analytics: ConsentItemOut
    ai_sharing: ConsentItemOut
    items: List[ConsentSettingItemOut] = []


class ConsentsEnvelopeOut(BaseModel):
    success: bool = True
    data: ConsentsDataOut


class ConsentToggleIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    accepted: bool
    policy_version: Optional[str] = None


class ConsentsUpdateIn(BaseModel):
    """Chỉ cho phép cập nhật `analytics` và `ai_sharing`.

    Tuân thủ API_CONTRACT mục 4.2: `service` không thể thu hồi qua endpoint này.
    """

    model_config = ConfigDict(extra="forbid")
    analytics: Optional[ConsentToggleIn] = None
    ai_sharing: Optional[ConsentToggleIn] = None
