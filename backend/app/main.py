import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.attendance import router as attendance_router
from app.api.v1.auth import router as auth_router
from app.api.v1.feedback import router as feedback_router
from app.api.v1.meals import router as meals_router
from app.api.v1.menu import router as menu_router
from app.api.v1.operations import router as operations_router
from app.api.v1.recommendations import router as recommendations_router
from app.api.v1.staff import router as staff_router
from app.api.v1.students import router as students_router
from app.config import settings
from app.database import SessionLocal
from app.services.scheduling import ensure_daily_meal_sessions

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Ensure standard daily meal sessions exist on server startup."""
    try:
        with SessionLocal() as db:
            ensure_daily_meal_sessions(db)
    except Exception as exc:
        logger.warning("Startup daily meal session scheduling check: %s", exc)
    yield


app = FastAPI(
    title="MessIQ API",
    version="0.1.0",
    description="Hostel Mess Management, Meal Attendance & Food Intelligence System",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api/v1")
app.include_router(students_router, prefix="/api/v1")
app.include_router(staff_router, prefix="/api/v1")
app.include_router(menu_router, prefix="/api/v1")
app.include_router(meals_router, prefix="/api/v1")
app.include_router(attendance_router, prefix="/api/v1")
app.include_router(operations_router, prefix="/api/v1")
app.include_router(feedback_router, prefix="/api/v1")
app.include_router(recommendations_router, prefix="/api/v1")


@app.get("/health", tags=["health"])
def health_check() -> dict[str, str]:
    """Minimal liveness check for Phase 02B smoke testing."""
    return {"status": "ok", "service": "messiq-backend", "env": settings.APP_ENV}
