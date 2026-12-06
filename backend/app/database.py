# File: backend/app/database.py
"""asyncpg connection pool (Supabase Postgres). Runs migrations/*.sql on startup."""

import logging
from pathlib import Path

import asyncpg

from app.config import get_settings

log = logging.getLogger("uvicorn.error")
_pool: asyncpg.Pool | None = None
MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"


async def _run_migrations(pool: asyncpg.Pool) -> None:
    async with pool.acquire() as conn:
        for f in sorted(MIGRATIONS_DIR.glob("0*.sql")):
            try:
                await conn.execute(f.read_text())
                log.info("FYBSave: migration %s OK", f.name)
            except Exception as exc:  # keep running, but say what failed
                log.error("FYBSave: migration %s FAILED: %s", f.name, exc)


async def create_pool() -> asyncpg.Pool:
    global _pool
    settings = get_settings()
    local = "localhost" in settings.database_url or "127.0.0.1" in settings.database_url or "host=/" in settings.database_url
    _pool = await asyncpg.create_pool(
        dsn=settings.database_url,
        min_size=1,
        max_size=10,
        command_timeout=30,
        statement_cache_size=0,           # required for Supabase's pooler
        ssl=None if local else "require",  # Supabase requires SSL
    )
    await _run_migrations(_pool)
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


def get_pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError("Database pool has not been initialised")
    return _pool
