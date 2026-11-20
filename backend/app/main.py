from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import logging

from app.core.config import settings
from app.core.database import engine, Base
from app.models import *  # import all models to register metadata

from app.api.v1.auth import router as auth_router
from app.api.v1.questionnaires import router as questionnaires_router
from app.api.v1.ai import router as ai_router
from app.api.v1.journals import router as journals_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.community import router as community_router
from app.api.v1.professionals import router as professionals_router
from app.api.v1.tarot import router as tarot_router
from app.api.v1.numerology import router as numerology_router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize database schema
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    description="MIND TRACE AI - Vietnamese-first AI-powered mental wellness API platform.",
    version="1.0.0",
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register versioned API v1 routers
app.include_router(auth_router, prefix=settings.API_V1_STR)
app.include_router(questionnaires_router, prefix=settings.API_V1_STR)
app.include_router(ai_router, prefix=settings.API_V1_STR)
app.include_router(journals_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(community_router, prefix=settings.API_V1_STR)
app.include_router(professionals_router, prefix=settings.API_V1_STR)
app.include_router(tarot_router, prefix=settings.API_V1_STR)
app.include_router(numerology_router, prefix=settings.API_V1_STR)


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "version": "1.0.0",
        "ai_provider": settings.AI_PROVIDER,
    }


@app.get("/")
def root():
    return {
        "message": "Welcome to Mind Trace AI API",
        "docs": "/docs",
        "api_v1": settings.API_V1_STR,
    }

