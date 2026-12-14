"""Unified Global Search API v1 Router (/api/v1/search)."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.models.user import User
from app.services.search_service import GlobalSearchService

router = APIRouter(prefix="/search", tags=["Global Search"])


@router.get("")
def global_search(
    q: str = Query("", max_length=120, description="Từ khóa tìm kiếm (hỗ trợ tiếng Việt không dấu)"),
    types: Optional[str] = Query(
        None,
        description="Danh sách nhóm cần tìm, cách nhau bằng dấu phẩy (features,experts,exercises,knowledge,community,journals)",
    ),
    limit: int = Query(5, ge=1, le=20, description="Số kết quả tối đa mỗi nhóm"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    parsed_types = (
        {t.strip().lower() for t in types.split(",") if t.strip()}
        if types
        else None
    )
    return ok(
        GlobalSearchService.search(
            db,
            current_user,
            q=q,
            types=parsed_types,
            limit_per_group=limit,
        )
    )
