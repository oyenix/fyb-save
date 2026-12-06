# File: backend/app/main.py
"""FYBSave API: personal savings goals and class contribution pots, paid through Bachs."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import close_pool, create_pool
from app.routers import auth, goals, money, pots


@asynccontextmanager
async def lifespan(app: FastAPI):
    await create_pool()
    yield
    await close_pool()


settings = get_settings()
app = FastAPI(
    title="FYBSave API",
    description="Save toward your FYB and pay class contributions in instalments.",
    version="1.0.0",
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None,
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["Auth"])
app.include_router(goals.router, prefix="/goals", tags=["Goals"])
app.include_router(pots.router, prefix="/pots", tags=["Pots"])
app.include_router(money.router, tags=["Money"])


@app.get("/health", tags=["Health"])
async def health() -> dict:
    return {"status": "ok", "service": "fybsave-api"}
