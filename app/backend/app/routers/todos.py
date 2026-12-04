from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import db_session
from ..dependencies import user_from_token
from ..models import Todo, User
from ..schemas import TodoInput, TodoOut, TodoUpdate

router = APIRouter()

@router.get("/todos", response_model=list[TodoOut])
def list_todos(user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    return db.scalars(select(Todo).where(Todo.user_id == user.id).order_by(Todo.completed, Todo.created_at.desc())).all()

@router.post("/todos", response_model=TodoOut)
def create_todo(body: TodoInput, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    todo = Todo(user_id=user.id, title=body.title, completed=body.completed)
    db.add(todo)
    db.commit()
    db.refresh(todo)
    return todo

@router.patch("/todos/{todo_id}", response_model=TodoOut)
def update_todo(todo_id: int, body: TodoUpdate, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    todo = db.scalar(select(Todo).where(Todo.id == todo_id, Todo.user_id == user.id))
    if todo is None:
        raise HTTPException(404, "Todo not found")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(todo, key, value)
    db.commit()
    db.refresh(todo)
    return todo

@router.delete("/todos/{todo_id}")
def delete_todo(todo_id: int, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    todo = db.scalar(select(Todo).where(Todo.id == todo_id, Todo.user_id == user.id))
    if todo is None:
        raise HTTPException(404, "Todo not found")
    db.delete(todo)
    db.commit()
    return {"deleted": True}
