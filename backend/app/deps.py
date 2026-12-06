# File: backend/app/deps.py
"""Shared FastAPI dependencies: a database connection and the logged-in member."""

from typing import Annotated

import asyncpg
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt

from app.config import get_settings
from app.database import get_pool

_bearer = HTTPBearer(auto_error=True)
_optional_bearer = HTTPBearer(auto_error=False)


async def get_db():
    async with get_pool().acquire() as conn:
        yield conn


DbConn = Annotated[asyncpg.Connection, Depends(get_db)]


async def _user_from_token(conn, token: str) -> dict | None:
    s = get_settings()
    try:
        user_id = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm]).get("sub")
    except JWTError:
        return None
    if not user_id:
        return None
    row = await conn.fetchrow("SELECT * FROM users WHERE id = $1", user_id)
    return dict(row) if row and row["is_active"] else None


async def get_current_user(
    conn: DbConn, credentials: Annotated[HTTPAuthorizationCredentials, Depends(_bearer)]
) -> dict:
    user = await _user_from_token(conn, credentials.credentials)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Please log in again")
    return user


async def get_optional_user(
    conn: DbConn, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_optional_bearer)]
) -> dict | None:
    return await _user_from_token(conn, credentials.credentials) if credentials else None


CurrentUser = Annotated[dict, Depends(get_current_user)]
OptionalUser = Annotated[dict | None, Depends(get_optional_user)]
