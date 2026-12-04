from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field, model_validator

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    app_env: str = "development"
    database_url: str = "postgresql+psycopg://chronoflow:chronoflow_dev@127.0.0.1:5433/chronoflow"
    jwt_secret: str = "local-development-secret-change-me"
    dev_otp: str = "123456"
    cors_origins: str = "http://localhost:5173,http://localhost:8081"
    sms_provider: str = ""
    aliyun_sms_access_key_id: str = ""
    aliyun_sms_access_key_secret: str = ""
    aliyun_sms_sign_name: str = ""
    aliyun_sms_template_code: str = ""
    email_smtp_host: str = ""
    email_smtp_port: int = 587
    email_smtp_username: str = ""
    email_smtp_password: str = ""
    email_from: str = ""
    email_use_starttls: bool = True
    mail_provider: str = ""
    aliyun_dm_access_key_id: str = ""
    aliyun_dm_access_key_secret: str = ""
    aliyun_dm_account_name: str = ""
    aliyun_dm_from_alias: str = ""
    aliyun_cloudauth_access_key_id: str = ""
    aliyun_cloudauth_access_key_secret: str = ""
    aliyun_cloudauth_endpoint: str = "cloudauth.cn-shanghai.aliyuncs.com"
    aliyun_cloudauth_scene_id: int = 0
    realname_data_key: str = ""
    realname_return_url: str = "https://www.aliyun.com"
    dashscope_api_key: str = ""
    qwen_model: str = "qwen3.8-flash"
    qwen_base_url: str = "https://dashscope.aliyuncs.com/compatible-mode/v1"
    qwen_context_window_tokens: int = Field(default=1_000_000, gt=0)
    qwen_temperature: float = Field(default=0.2, ge=0, le=2)
    qwen_timeout_seconds: float = Field(default=120, gt=0)
    qwen_max_retries: int = Field(default=2, ge=0, le=10)
    agent_system_prompt: str = "你是时纪流里的纪灵。请用自然、友善、清楚的简体中文回答，并优先帮助用户理解和整理信息。"
    agent_skills_dir: str = ""
    agent_mcp_connections_json: str = "[]"

    @model_validator(mode="after")
    def validate_production_security(self):
        if self.app_env.lower() != "production":
            return self
        for name, value in (("JWT_SECRET", self.jwt_secret),):
            if len(value) < 32 or "change-me" in value.lower() or "replace-with" in value.lower():
                raise ValueError(f"{name} must be a unique secret of at least 32 characters in production")
        origins = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
        if not origins or "*" in origins:
            raise ValueError("CORS_ORIGINS must list explicit origins in production")
        if self.dev_otp:
            raise ValueError("DEV_OTP must be empty in production")
        return self

settings = Settings()
