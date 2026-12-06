# File: backend/app/config.py
"""Settings, read from environment variables (or backend/.env)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Database (Supabase Postgres connection string)
    database_url: str

    # Login tokens
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24 * 7  # stay logged in for a week

    # Bachs (payments + payouts)
    bachs_secret_key: str            # sk_sandbox_... for testing, live key in production
    bachs_webhook_secret: str        # signing secret of your Bachs webhook endpoint
    bachs_api_url: str = ""          # optional override; picked from the key when empty

    # App
    app_env: str = "development"
    frontend_url: str = "http://localhost:3000"   # several sites allowed, comma-separated; the first is the main one

    # FYBSave takes no fee. A 3% charge for Bachs is added on top of every
    # payment (shown before the member pays), so the full amount goes into the
    # goal or pot. Set to 0 to absorb it yourself, but then you must keep extra
    # money in your Bachs balance, or the last withdrawals will fail.
    payment_fee_percent: float = 3.0

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def site_url(self) -> str:
        """The main website (first one in FRONTEND_URL), used in payment return links."""
        first = self.frontend_url.split(",")[0].strip().rstrip("/")
        return first or "http://localhost:3000"

    @property
    def allowed_origins(self) -> list[str]:
        origins = [u.strip().rstrip("/") for u in self.frontend_url.split(",") if u.strip()]
        if not self.is_production:
            origins += ["http://localhost:3000", "http://127.0.0.1:3000"]
        return origins


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]