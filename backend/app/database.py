from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings

# Synchronous SQLAlchemy engine using the psycopg 3 driver
engine = create_engine(
    settings.DATABASE_URL,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


class Base(DeclarativeBase):
    """Base class for SQLAlchemy ORM models (tables added in later phases)."""


def get_db() -> Generator[Session, None, None]:
    """Yield a synchronous database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
