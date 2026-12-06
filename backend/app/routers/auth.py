# File: backend/app/routers/auth.py
"""Register, log in, and who am I."""

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, status
from jose import jwt
from passlib.context import CryptContext

from app.config import get_settings
from app.deps import CurrentUser, DbConn
from app.schemas import LoginRequest, RegisterRequest, TokenResponse, UserOut

router = APIRouter()
_pwd = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _token(user_id: str) -> TokenResponse:
    s = get_settings()
    seconds = s.access_token_expire_minutes * 60
    now = datetime.now(tz=timezone.utc)
    token = jwt.encode({"sub": user_id, "iat": now, "exp": now + timedelta(seconds=seconds)}, s.jwt_secret, algorithm=s.jwt_algorithm)
    return TokenResponse(access_token=token, expires_in=seconds)


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, conn: DbConn) -> TokenResponse:
    email = str(body.email).lower()
    if await conn.fetchval("SELECT 1 FROM users WHERE email = $1", email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with that email already exists")
    user_id = await conn.fetchval(
        "INSERT INTO users (email, full_name, phone, hashed_password) VALUES ($1, $2, $3, $4) RETURNING id",
        email, body.full_name, body.phone, _pwd.hash(body.password),
    )
    return _token(str(user_id))


@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, conn: DbConn) -> TokenResponse:
    row = await conn.fetchrow("SELECT id, hashed_password, is_active FROM users WHERE email = $1", str(body.email).lower())
    if row is None or not _pwd.verify(body.password, row["hashed_password"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not row["is_active"]:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive")
    return _token(str(row["id"]))


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    return UserOut(id=str(user["id"]), email=user["email"], full_name=user["full_name"], phone=user["phone"])
