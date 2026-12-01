from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    APP_ENV: str = "development"
    SECRET_KEY: str = "dev-placeholder-secret"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    DATABASE_URL: str = "postgresql+psycopg://messiq_user:CHANGE_ME@localhost:5432/messiq_db"
    CORS_ORIGINS: str = "http://localhost:3000"
    APP_TIMEZONE: str = "Asia/Kolkata"
    FEEDBACK_WINDOW_HOURS: int = 48
    FEEDBACK_MAX_ELIGIBLE_SESSIONS: int = 5
    TRUSTED_PROXY_IPS: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def trusted_proxy_ips_list(self) -> list[str]:
        return [ip.strip() for ip in self.TRUSTED_PROXY_IPS.split(",") if ip.strip()]


settings = Settings()
