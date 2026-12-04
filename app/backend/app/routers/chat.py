from __future__ import annotations

import logging
from datetime import datetime, timezone
from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..agent.configuration import SelectedSkill, build_agent_prompt
from ..agent.provider import llm_provider
from ..agent.runner import AgentRequest, LangChainAgentRunner
from ..agent.streaming import ChatStreamingService
from ..chat_memory import (
    ChatContextLimitReached,
    prepare_message,
    refresh_usage,
    usage_percent,
)
from ..config import settings
from ..database import SessionLocal
from ..dependencies import user_from_token
from ..models import ChatConversation, ChatMessage, User
from ..schemas import ChatConversationOut, ChatInput, ChatMessageOut, ChatOutput

router = APIRouter()


@lru_cache(maxsize=1)
def _agent_runner() -> LangChainAgentRunner:
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 对话暂未配置")
    return LangChainAgentRunner(llm_provider())


@lru_cache(maxsize=1)
def _streaming_service() -> ChatStreamingService:
    return ChatStreamingService(_agent_runner())


def owned_conversation(db: Session, conversation_id: int, user_id: int) -> ChatConversation:
    conversation = db.scalar(select(ChatConversation).where(
        ChatConversation.id == conversation_id,
        ChatConversation.user_id == user_id,
    ))
    if conversation is None:
        raise HTTPException(404, "会话不存在")
    return conversation


def ensure_conversation(db: Session, conversation_id: int | None, user_id: int, first_message: str) -> ChatConversation:
    if conversation_id is not None:
        return owned_conversation(db, conversation_id, user_id)
    conversation = ChatConversation(user_id=user_id, title=first_message[:40])
    db.add(conversation)
    db.flush()
    return conversation


def conversation_history(db: Session, conversation_id: int) -> list[ChatMessage]:
    return list(db.scalars(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.id)
    ).all())


def conversation_out(conversation: ChatConversation) -> ChatConversationOut:
    return ChatConversationOut(
        id=conversation.id,
        title=conversation.title,
        updated_at=conversation.updated_at,
        message_count=len(conversation.messages),
        context_tokens=conversation.context_tokens,
        context_window_tokens=settings.qwen_context_window_tokens,
        context_usage_percent=usage_percent(conversation.context_tokens),
        compacted_message_count=conversation.compacted_message_count,
        last_compacted_at=conversation.last_compacted_at,
    )


def _save_user_message(db: Session, conversation: ChatConversation, message: str) -> None:
    if conversation.title == "新对话" and not conversation.messages:
        conversation.title = message[:40]
    db.add(ChatMessage(conversation_id=conversation.id, role="user", content=message))
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()


def _save_assistant_message(db: Session, conversation: ChatConversation, reply: str) -> None:
    db.add(ChatMessage(conversation_id=conversation.id, role="assistant", content=reply))
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()


def _prepare_request(db: Session, body: ChatInput, user: User):
    message = body.message.strip()
    if not message:
        raise HTTPException(400, "请输入消息")
    conversation = ensure_conversation(db, body.conversation_id, user.id, message)
    history = conversation_history(db, conversation.id)
    system_prompt, skills = build_agent_prompt()
    return conversation, message, history, system_prompt, skills


@router.get("/ai/conversations", response_model=list[ChatConversationOut])
def list_conversations(user: User = Depends(user_from_token)):
    with SessionLocal() as db:
        conversations = db.scalars(
            select(ChatConversation)
            .where(ChatConversation.user_id == user.id)
            .where(ChatConversation.messages.any(ChatMessage.role == "assistant"))
            .order_by(ChatConversation.updated_at.desc(), ChatConversation.id.desc())
        ).all()
        return [conversation_out(conversation) for conversation in conversations]


@router.post("/ai/conversations", response_model=ChatConversationOut)
def create_conversation(user: User = Depends(user_from_token)):
    with SessionLocal() as db:
        conversation = ChatConversation(user_id=user.id)
        db.add(conversation)
        db.commit()
        db.refresh(conversation)
        return conversation_out(conversation)


@router.get("/ai/conversations/{conversation_id}/messages", response_model=list[ChatMessageOut])
def list_messages(conversation_id: int, user: User = Depends(user_from_token)):
    with SessionLocal() as db:
        conversation = owned_conversation(db, conversation_id, user.id)
        return [ChatMessageOut(
            id=item.id,
            role=item.role,
            content=item.content,
            metadata=item.message_metadata,
            created_at=item.created_at,
        ) for item in conversation_history(db, conversation.id)]


@router.delete("/ai/conversations/{conversation_id}")
def delete_conversation(conversation_id: int, user: User = Depends(user_from_token)):
    with SessionLocal() as db:
        conversation = owned_conversation(db, conversation_id, user.id)
        db.delete(conversation)
        db.commit()
        return {"ok": True}


@router.post("/ai/chat", response_model=ChatOutput)
async def chat(body: ChatInput, user: User = Depends(user_from_token)):
    try:
        with SessionLocal() as db:
            conversation, message, history, system_prompt, skills = _prepare_request(db, body, user)
            prepared = await prepare_message(db, conversation, history, message, system_prompt)
            conversation_id = conversation.id
            _save_user_message(db, conversation, message)
        request = AgentRequest(
            messages=prepared.messages,
            system_prompt=prepared.system_prompt,
            skills=skills,
        )
        reply = await _agent_runner().invoke(request)
        if not reply.strip():
            raise ValueError("Qwen returned an empty response")
        with SessionLocal() as db:
            conversation = owned_conversation(db, conversation_id, user.id)
            _save_assistant_message(db, conversation, reply)
            await refresh_usage(db, conversation, conversation_history(db, conversation_id), system_prompt)
        return ChatOutput(reply=reply)
    except ChatContextLimitReached:
        raise HTTPException(413, "上下文接近模型上限，请开启新会话后继续")
    except HTTPException:
        raise
    except Exception as exc:
        logging.exception("AI chat request failed for user %s", user.id)
        raise HTTPException(502, "纪灵暂时无法回复，请稍后再试") from exc


@router.post("/ai/chat/stream")
async def chat_stream(body: ChatInput, user: User = Depends(user_from_token)):
    if not settings.dashscope_api_key:
        raise HTTPException(503, "AI 对话暂未配置")
    try:
        with SessionLocal() as db:
            conversation, message, history, system_prompt, skills = _prepare_request(db, body, user)
            prepared = await prepare_message(db, conversation, history, message, system_prompt)
            conversation_id = conversation.id
            _save_user_message(db, conversation, message)
    except ChatContextLimitReached as exc:
        raise HTTPException(413, "上下文接近模型上限，请开启新会话后继续") from exc

    async def events():
        async for event in _streaming_service().stream_message(
            user_id=user.id,
            conversation_id=conversation_id,
            messages=prepared.messages,
            system_prompt=prepared.system_prompt,
            memory_system_prompt=system_prompt,
            skills=skills,
            memory_compacted=prepared.compacted,
        ):
            yield event

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
