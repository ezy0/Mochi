"""Database engine, session, and base model configuration."""
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import DATABASE_URL

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    """Declarative base for all models."""
    pass


def get_db():
    """Dependency that yields a database session and ensures cleanup."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all tables (idempotent) and seed initial data when empty."""
    Base.metadata.create_all(bind=engine)

    # Seed only when the words table is empty (works for any backend and
    # covers both brand-new databases and pre-existing files with no data).
    from seed import seed_words

    with SessionLocal() as db:
        seed_words(db)
