from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import db_session
from ..dependencies import admin_guard, admin_operator
from ..admin_security import verify_password
from ..challenges import limit_admin_login
from ..config import settings
from ..models import Event, Todo, User, AdminAccount
from ..schemas import EventInput, EventOut, TodoOut, TodoUpdate, event_out

router = APIRouter()

class AdminLogin(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)

@router.post('/admin/login')
def admin_login(body: AdminLogin, request: Request, db: Session = Depends(db_session)):
    limit_admin_login(body.username, request.client.host if request.client else 'unknown')
    admin = db.scalar(select(AdminAccount).where(AdminAccount.username == body.username))
    if not admin or admin.disabled or not verify_password(body.password, admin.password_hash):
        raise HTTPException(401, '账号或密码错误')
    token = jwt.encode({'sub': str(admin.id), 'type': 'admin', 'exp': datetime.now(timezone.utc) + timedelta(hours=8)}, settings.jwt_secret, algorithm='HS256')
    return {'access_token': token, 'role': admin.role}

@router.get("/admin/users", dependencies=[Depends(admin_guard)])
def admin_users(db: Session = Depends(db_session)):
    return [{"id": u.id, "phone": u.phone, "disabled": u.disabled, "created_at": u.created_at} for u in db.scalars(select(User).order_by(User.id.desc())).all()]

@router.patch("/admin/users/{user_id}/status", dependencies=[Depends(admin_operator)])
def admin_user_status(user_id: int, disabled: bool, db: Session = Depends(db_session)):
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(404, "User not found")
    user.disabled = disabled
    db.commit()
    return {"id": user.id, "disabled": user.disabled}

@router.get("/admin/users/{user_id}/events", response_model=list[EventOut], dependencies=[Depends(admin_guard)])
def admin_events(user_id: int, db: Session = Depends(db_session)):
    return [event_out(e) for e in db.scalars(select(Event).where(Event.user_id == user_id).order_by(Event.start_at)).all()]

@router.get("/admin/users/{user_id}/todos", response_model=list[TodoOut], dependencies=[Depends(admin_guard)])
def admin_todos(user_id: int, db: Session = Depends(db_session)):
    return db.scalars(select(Todo).where(Todo.user_id == user_id).order_by(Todo.completed, Todo.created_at.desc())).all()

@router.delete("/admin/events/{event_id}", dependencies=[Depends(admin_operator)])
def admin_delete_event(event_id: int, db: Session = Depends(db_session)):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(404, "Event not found")
    db.delete(event)
    db.commit()
    return {"deleted": True}

@router.put("/admin/events/{event_id}", response_model=EventOut, dependencies=[Depends(admin_operator)])
def admin_update_event(event_id: int, body: EventInput, db: Session = Depends(db_session)):
    event = db.get(Event, event_id)
    if event is None:
        raise HTTPException(404, "Event not found")
    for key in ("title", "start_at", "notes", "place_name", "address", "latitude", "longitude", "reminder_minutes"):
        setattr(event, key, getattr(body, key))
    event.recurrence = json.dumps(body.recurrence.model_dump()) if body.recurrence else None
    db.commit()
    db.refresh(event)
    return event_out(event)

@router.delete("/admin/todos/{todo_id}", dependencies=[Depends(admin_operator)])
def admin_delete_todo(todo_id: int, db: Session = Depends(db_session)):
    todo = db.get(Todo, todo_id)
    if todo is None:
        raise HTTPException(404, "Todo not found")
    db.delete(todo)
    db.commit()
    return {"deleted": True}

@router.patch("/admin/todos/{todo_id}", response_model=TodoOut, dependencies=[Depends(admin_operator)])
def admin_update_todo(todo_id: int, body: TodoUpdate, db: Session = Depends(db_session)):
    todo = db.get(Todo, todo_id)
    if todo is None:
        raise HTTPException(404, "Todo not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(todo, key, value)
    db.commit()
    db.refresh(todo)
    return todo
