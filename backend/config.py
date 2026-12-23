from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent


class Settings(BaseSettings):
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    gemini_fallback_model: str = "gemini-2.5-flash"
    github_token: str = ""
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    jobs_dir: str = str(ROOT_DIR / "jobs_data")
    cache_dir: str = str(BASE_DIR / ".cache")

    max_repo_files: int = 500
    max_repo_lines: int = 150_000
    clone_timeout_sec: int = 60
    cmd_timeout_sec: int = 120
    max_agent_steps: int = 10
    allow_untrusted_wrappers: bool = False
    max_concurrent_jobs: int = 2
    max_cached_repos: int = 12

    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR / ".env"), str(ROOT_DIR / ".env")),
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins or ["http://localhost:5173", "http://127.0.0.1:5173"]

    @property
    def has_gemini_key(self) -> bool:
        key = self.gemini_api_key.strip()
        return bool(key and key.lower() != "placeholder")

    @property
    def has_github_token(self) -> bool:
        tok = self.github_token.strip()
        return bool(tok and tok.lower() != "placeholder")


settings = Settings()
