"""Application configuration loaded from environment variables."""

from functools import lru_cache
import logging
import os
from pathlib import Path
import secrets
from dotenv import load_dotenv
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Load root .env first, then backend/.env if present (without overriding real env vars)
_ROOT_DIR = Path(__file__).resolve().parent.parent.parent.parent
load_dotenv(_ROOT_DIR / ".env")
load_dotenv(_ROOT_DIR / "backend" / ".env")

logger = logging.getLogger(__name__)


class Settings(BaseSettings):
    """Runtime settings for the ResearchMind API."""

    model_config = SettingsConfigDict(extra="ignore")

    environment: str = Field(default="development", alias="ENVIRONMENT")
    tavily_api_key: str = Field(default="", alias="TAVILY_API_KEY")
    tavily_free_limit: int = Field(default=10, ge=0, alias="TAVILY_FREE_LIMIT")
    session_secret: str = Field(default="", alias="SESSION_SECRET")
    cookie_secure: bool = Field(default=False, alias="COOKIE_SECURE")
    database_path: str = Field(
        default=str(_ROOT_DIR / "backend" / "data" / "prob.db"),
        alias="DATABASE_PATH",
    )
    cors_origins: str = Field(
        default="http://localhost:3000,http://127.0.0.1:3000",
        alias="CORS_ORIGINS",
    )
    max_topic_length: int = Field(default=500, ge=50, le=2000, alias="MAX_TOPIC_LENGTH")
    rate_limit_per_minute: int = Field(default=15, ge=1, le=300, alias="RATE_LIMIT_PER_MINUTE")

    def model_post_init(self, __context: object) -> None:
        if not self.session_secret:
            if self.environment.lower() == "production":
                raise RuntimeError(
                    "SESSION_SECRET must be set in production to protect user BYOK cookies."
                )
            # Ephemeral secret for local dev when SESSION_SECRET is omitted
            self.session_secret = secrets.token_urlsafe(32)
            logger.warning(
                "SESSION_SECRET not set; generated an ephemeral dev secret. "
                "Set SESSION_SECRET in .env for persistent sessions."
            )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def has_server_tavily_key(self) -> bool:
        return bool(self.tavily_api_key and self.tavily_api_key.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
