from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select

from ..database import SessionLocal
from ..dependencies import user_from_token
from ..models import AgentToolCallAudit, ChatConversation, User

router = APIRouter(prefix="/ai")


@router.get("/conversations/{conversation_id}/tool-call-audits")
def list_tool_call_audits(conversation_id: int, user: User = Depends(user_from_token)):
    with SessionLocal() as db:
        owned = db.scalar(select(ChatConversation.id).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == user.id,
        ))
        if owned is None:
            raise HTTPException(404, "会话不存在")
        values = db.scalars(select(AgentToolCallAudit).where(
            AgentToolCallAudit.conversation_id == conversation_id,
            AgentToolCallAudit.user_id == user.id,
        ).order_by(AgentToolCallAudit.started_at)).all()
        return [{
            "id": item.call_id,
            "tool_name": item.tool_name,
            "status": item.status,
            "arguments": item.arguments,
            "result_summary": item.result_summary,
            "error_message": item.error_message,
            "started_at": item.started_at,
            "completed_at": item.completed_at,
            "duration_ms": item.duration_ms,
        } for item in values]
