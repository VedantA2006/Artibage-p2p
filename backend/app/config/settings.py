"""Application configuration using pydantic-settings."""
from __future__ import annotations

import secrets
from pathlib import Path
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[3]
DATA_DIR = ROOT_DIR / "data"
LOGS_DIR = ROOT_DIR / "logs"
DATA_DIR.mkdir(parents=True, exist_ok=True)
LOGS_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Elvaris Arbitrage Terminal"
    company_name: str = "Elvaris Capital"
    environment: str = "local"
    debug: bool = False

    backend_host: str = "127.0.0.1"
    backend_port: int = 8000
    frontend_origin: str = "http://localhost:3000"

    database_url: str = f"sqlite:///{(DATA_DIR / 'elvaris.db').as_posix()}"

    default_poll_interval_seconds: int = 30
    stale_quote_max_age_seconds: int = 120

    elvaris_secret_key: str = ""
    elvaris_auth_enabled: bool = False
    elvaris_admin_username: str = "admin"
    elvaris_admin_password: str = ""

    telegram_bot_token: str = ""
    telegram_chat_id: str = ""

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_to: str = ""

    def resolved_secret_key(self) -> str:
        if self.elvaris_secret_key:
            return self.elvaris_secret_key
        key_file = DATA_DIR / ".local_key"
        if key_file.exists():
            return key_file.read_text(encoding="utf-8").strip()
        generated = secrets.token_urlsafe(32)
        key_file.write_text(generated, encoding="utf-8")
        return generated


@lru_cache
def get_settings() -> Settings:
    return Settings()
