import asyncio
from contextlib import asynccontextmanager
import logging
import sys

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.database import SessionLocal
from app.services.session_lifecycle_worker import lifecycle_worker_loop

from app.api.middleware.envelope import EnvelopeAndRequestIDMiddleware
from app.api.v1.admin import router as admin_router
from app.api.v1.ai import router as ai_router
from app.api.v1.app import router as app_config_router
from app.api.v1.devices import router as devices_router
from app.api.v1.auth import router as auth_router
from app.api.v1.chat_sessions import mood_router as chat_mood_router, router as chat_sessions_router
from app.api.v1.screening_sessions import router as screening_sessions_router
from app.api.v1.deep_questions import router as deep_questions_router
from app.api.v1.user_memory import router as user_memory_router
from app.api.v1.community import router as community_router
from app.api.v1.consents import router as consents_router
from app.api.v1.consultation_chat import router as consultation_chat_router
from app.api.v1.dashboard import router as dashboard_router
from app.api.v1.journals import router as journals_router
from app.api.v1.knowledge import router as knowledge_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.numerology import router as numerology_router
from app.api.v1.payments import router as payments_router
from app.api.v1.professionals import router as professionals_router
from app.api.v1.appointments import appointments_router, experts_router
from app.api.v1.questionnaires import router as questionnaires_router
from app.api.v1.social_messenger import router as social_messenger_router
from app.api.v1.realtime import router as realtime_router
from app.api.v1.search import router as search_router
from app.api.v1.tarot import router as tarot_router
from app.api.v1.vip import router as vip_router
from app.api.v1.wellness import router as wellness_router
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.startup_checks import validate_startup

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Tuân thủ RULE mục 6.3.1: Không gọi Base.metadata.create_all() ở đây; quản lý schema qua Alembic.
# Tuân thủ RULE mục 6.4.4: Tắt /docs, /redoc, /openapi.json khi ENV=production.
is_production = settings.ENV == "production"

validate_startup(settings)

@asynccontextmanager
async def _app_lifespan(_app: FastAPI):
    worker_task = None
    if "pytest" not in sys.modules and (settings.ENV or "").lower() != "test":
        try:
            from app.services.knowledge_seed import seed_default_knowledge_articles

            seed_db = SessionLocal()
            try:
                created_k, updated_k = seed_default_knowledge_articles(seed_db)
                if created_k or updated_k:
                    logger.info(
                        "Seeded default knowledge articles: created=%s updated=%s",
                        created_k,
                        updated_k,
                    )
            finally:
                seed_db.close()
        except Exception as exc:
            logger.warning("Knowledge seed skipped at startup: %s", exc)
        worker_task = asyncio.create_task(lifecycle_worker_loop(SessionLocal, interval_seconds=30))
    try:
        yield
    finally:
        if worker_task is not None:
            worker_task.cancel()
            try:
                await worker_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=None if is_production else f"{settings.API_V1_STR}/openapi.json",
    docs_url=None if is_production else "/docs",
    redoc_url=None if is_production else "/redoc",
    description="MIND TRACE AI - Vietnamese-first AI-powered mental wellness API platform.",
    version="1.0.0",
    lifespan=_app_lifespan,
)

# Register global exception handlers & Envelope v1.1 / X-Request-ID middleware
register_exception_handlers(app)
app.add_middleware(EnvelopeAndRequestIDMiddleware)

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
app.include_router(app_config_router, prefix=settings.API_V1_STR)
app.include_router(devices_router, prefix=settings.API_V1_STR)
app.include_router(consents_router, prefix=settings.API_V1_STR)
app.include_router(questionnaires_router, prefix=settings.API_V1_STR)
app.include_router(ai_router, prefix=settings.API_V1_STR)
app.include_router(chat_sessions_router, prefix=settings.API_V1_STR)
app.include_router(chat_mood_router, prefix=settings.API_V1_STR)
app.include_router(screening_sessions_router, prefix=settings.API_V1_STR)
app.include_router(deep_questions_router, prefix=settings.API_V1_STR)
app.include_router(user_memory_router, prefix=settings.API_V1_STR)
app.include_router(journals_router, prefix=settings.API_V1_STR)
app.include_router(dashboard_router, prefix=settings.API_V1_STR)
app.include_router(community_router, prefix=settings.API_V1_STR)
app.include_router(professionals_router, prefix=settings.API_V1_STR)
app.include_router(payments_router, prefix=settings.API_V1_STR)
app.include_router(experts_router, prefix=settings.API_V1_STR)
app.include_router(appointments_router, prefix=settings.API_V1_STR)
app.include_router(consultation_chat_router, prefix=settings.API_V1_STR)
app.include_router(tarot_router, prefix=settings.API_V1_STR)
app.include_router(social_messenger_router, prefix=settings.API_V1_STR)
app.include_router(realtime_router, prefix=settings.API_V1_STR)
app.include_router(vip_router, prefix=settings.API_V1_STR)
app.include_router(numerology_router, prefix=settings.API_V1_STR)
app.include_router(notifications_router, prefix=settings.API_V1_STR)
app.include_router(knowledge_router, prefix=settings.API_V1_STR)
app.include_router(wellness_router, prefix=settings.API_V1_STR)
app.include_router(search_router, prefix=settings.API_V1_STR)
app.include_router(admin_router, prefix=settings.API_V1_STR)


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
        "docs": None if is_production else "/docs",
        "api_v1": settings.API_V1_STR,
    }
