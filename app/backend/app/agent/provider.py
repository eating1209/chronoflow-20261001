from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol, cast

from langchain_openai import ChatOpenAI

from ..config import settings


class LlmProvider(Protocol):
    def create_chat_model(self) -> ChatOpenAI: ...
class QwenOpenAIProvider:
    """OpenAI-compatible Qwen provider for Agent chat and memory."""

    def create_chat_model(self) -> ChatOpenAI:
        if not settings.dashscope_api_key:
            raise RuntimeError("AI 对话暂未配置")
        return ChatOpenAI(
            model=settings.qwen_model,
            api_key=settings.dashscope_api_key,
            base_url=settings.qwen_base_url,
            temperature=settings.qwen_temperature,
            timeout=settings.qwen_timeout_seconds,
            max_retries=settings.qwen_max_retries,
        )

    async def check_readiness(self) -> dict[str, object]:
        try:
            await self.create_chat_model().ainvoke("Return exactly: ready")
        except Exception as exc:
            return {"ok": False, "model": settings.qwen_model, "error": type(exc).__name__}
        return {"ok": True, "model": settings.qwen_model}


def _provider() -> LlmProvider:
    return _QWEN_PROVIDER


_QWEN_PROVIDER = QwenOpenAIProvider()


def llm_provider() -> LlmProvider:
    return _provider()


def model_text(value: object) -> str:
    content = getattr(value, "content", value)
    if isinstance(content, str):
        return content
    if isinstance(content, Sequence) and not isinstance(content, (str, bytes)):
        parts: list[str] = []
        for item in cast(Sequence[object], content):
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and isinstance(item.get("text"), str):
                parts.append(cast(str, item["text"]))
        return "".join(parts)
    return ""
