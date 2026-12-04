from __future__ import annotations

import json
import logging
import re
from collections.abc import AsyncIterator, Sequence
from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select

from ..chat_memory import refresh_usage, usage_percent
from ..config import settings
from ..database import SessionLocal
from ..models import AgentToolCallAudit, ChatConversation, ChatMessage
from .configuration import SelectedSkill
from .runner import (
    AgentRequest,
    ContentDelta,
    LangChainAgentRunner,
    ReasoningDelta,
    ToolCallEvent,
)

logger = logging.getLogger(__name__)


class ChatStreamingService:
    def __init__(self, agent_runner: LangChainAgentRunner) -> None:
        self._agent_runner = agent_runner

    async def stream_message(
        self,
        *,
        user_id: int,
        conversation_id: int,
        messages: Sequence[dict[str, object]],
        system_prompt: str,
        memory_system_prompt: str,
        skills: Sequence[SelectedSkill],
        memory_compacted: bool = False,
    ) -> AsyncIterator[str]:
        if memory_compacted:
            yield _sse("memory.compacted", {"message": "纪灵已自动整理较早的对话记忆。为获得更连贯的交流体验，建议你重新开启一个会话。"})
        request = AgentRequest(messages, system_prompt, skills)
        reply: list[str] = []
        reasoning: list[str] = []
        tool_call_ids: list[str] = []
        try:
            async for event in self._agent_runner.stream(request):
                if isinstance(event, ContentDelta):
                    reply.append(event.delta)
                    yield _sse("content.delta", {"delta": event.delta, "sequence": len(reply)})
                elif isinstance(event, ReasoningDelta):
                    reasoning.append(event.delta)
                    yield _sse("reasoning.delta", {"delta": event.delta, "sequence": len(reasoning)})
                elif isinstance(event, ToolCallEvent):
                    _persist_tool_call(user_id, conversation_id, event)
                    if event.id not in tool_call_ids:
                        tool_call_ids.append(event.id)
                    payload: dict[str, object] = {"id": event.id, "name": event.name, "status": event.status}
                    if event.input is not None:
                        payload["input"] = _json_safe(event.input)
                    if event.output is not None:
                        payload["output"] = _tool_output(event.name, event.output)
                    yield _sse("tool.call", {"toolCall": payload})

            content = "".join(reply).strip()
            if not content:
                raise ValueError("Qwen returned an empty response")
            with SessionLocal() as db:
                conversation = db.scalar(select(ChatConversation).where(
                    ChatConversation.id == conversation_id,
                    ChatConversation.user_id == user_id,
                ))
                if conversation is None:
                    raise ValueError("Chat conversation disappeared")
                assistant = ChatMessage(
                    conversation_id=conversation.id,
                    role="assistant",
                    content=content,
                    message_metadata={
                        "reasoning": reasoning,
                        "toolCallIds": tool_call_ids,
                    },
                )
                db.add(assistant)
                conversation.updated_at = datetime.now(timezone.utc)
                db.commit()
                db.refresh(assistant)
                await refresh_usage(db, conversation, list(db.scalars(
                    select(ChatMessage).where(ChatMessage.conversation_id == conversation_id).order_by(ChatMessage.id)
                ).all()), memory_system_prompt)
                completion = {
                    "result": {
                        "session": {
                            "id": conversation.id,
                            "title": conversation.title,
                            "updatedAt": conversation.updated_at.isoformat(),
                            "messageCount": len(conversation.messages),
                            "memory": {
                                "contextTokens": conversation.context_tokens,
                                "contextWindowTokens": settings.qwen_context_window_tokens,
                                "contextUsagePercent": usage_percent(conversation.context_tokens),
                                "compactedMessageCount": conversation.compacted_message_count,
                                "lastCompactedAt": conversation.last_compacted_at.isoformat() if conversation.last_compacted_at else None,
                            },
                        },
                        "message": {
                            "id": assistant.id,
                            "role": assistant.role,
                            "content": assistant.content,
                            "metadata": assistant.message_metadata,
                            "createdAt": assistant.created_at.isoformat(),
                        },
                    }
                }
            yield _sse("complete", completion)
        except Exception:
            logger.exception("Streaming Agent request failed for user %s", user_id)
            yield _sse("error", {"error": {"code": "SYSTEM_INTERNAL_ERROR", "message": "纪灵暂时无法回复，请稍后重试"}})


def _sse(event_type: str, payload: dict[str, object]) -> str:
    event = {
        "id": f"evt_{uuid4().hex}",
        "type": event_type,
        "channel": "chat",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        **payload,
    }
    return f"event: {event_type}\ndata: {json.dumps(event, ensure_ascii=False, default=str)}\n\n"


def _json_safe(value: object) -> object:
    return json.loads(json.dumps(value, ensure_ascii=False, default=str))


def _tool_output(name: str, value: object) -> object:
    if name == "load_skill":
        content = getattr(value, "content", value)
        if isinstance(content, str):
            return {"summary": content.partition("\n")[0][:160]}
    return _json_safe(value)


def _persist_tool_call(user_id: int, conversation_id: int, event: ToolCallEvent) -> None:
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        audit = db.scalar(select(AgentToolCallAudit).where(AgentToolCallAudit.call_id == event.id))
        output = _json_safe(event.output) if event.output is not None else None
        summary = re.sub(
            r"(?:sk-[A-Za-z0-9_-]+|AKID[A-Za-z0-9]+)",
            "[redacted]",
            json.dumps(output, ensure_ascii=False, default=str),
        )[:2000] if output is not None else None
        if audit is None:
            db.add(AgentToolCallAudit(
                call_id=event.id,
                user_id=user_id,
                conversation_id=conversation_id,
                tool_name=event.name,
                status=event.status,
                arguments=_json_safe(event.input) if event.input is not None else {},
                result_summary=summary if event.status == "completed" else None,
                error_message=summary if event.status == "failed" else None,
                completed_at=now if event.status != "started" else None,
            ))
        else:
            audit.status = event.status
            audit.result_summary = summary if event.status == "completed" else audit.result_summary
            audit.error_message = summary if event.status == "failed" else audit.error_message
            audit.completed_at = now if event.status != "started" else None
            if event.status != "started":
                started_at = audit.started_at
                if started_at.tzinfo is None:
                    started_at = started_at.replace(tzinfo=timezone.utc)
                audit.duration_ms = max(0, int((now - started_at).total_seconds() * 1000))
            if event.input is not None:
                audit.arguments = _json_safe(event.input)
        db.commit()
