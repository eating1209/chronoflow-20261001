from __future__ import annotations

import json
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import db_session
from ..dependencies import user_from_token
from ..models import Event, User
from ..schemas import EventInput, EventOut, SkipInput, event_out

router = APIRouter()

@router.get("/events", response_model=list[EventOut])
def list_events(start: str | None = Query(default=None), end: str | None = Query(default=None), user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    query = select(Event).where(Event.user_id == user.id)
    if start:
        query = query.where(Event.start_at >= start)
    if end:
        query = query.where(Event.start_at < end)
    return [event_out(event) for event in db.scalars(query.order_by(Event.start_at)).all()]

@router.post("/events", response_model=EventOut)
def create_event(body: EventInput, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    event = Event(user_id=user.id, title=body.title, start_at=body.start_at, notes=body.notes, place_name=body.place_name, address=body.address, latitude=body.latitude, longitude=body.longitude, recurrence=json.dumps(body.recurrence.model_dump()) if body.recurrence else None, reminder_minutes=body.reminder_minutes)
    db.add(event)
    db.commit()
    db.refresh(event)
    return event_out(event)

@router.put("/events/{event_id}", response_model=EventOut)
def update_event(event_id: int, body: EventInput, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    event = db.scalar(select(Event).where(Event.id == event_id, Event.user_id == user.id))
    if event is None:
        raise HTTPException(404, "Event not found")
    for key in ("title", "start_at", "notes", "place_name", "address", "latitude", "longitude", "reminder_minutes"):
        setattr(event, key, getattr(body, key))
    event.recurrence = json.dumps(body.recurrence.model_dump()) if body.recurrence else None
    db.commit()
    db.refresh(event)
    return event_out(event)

@router.delete("/events/{event_id}")
def delete_event(event_id: int, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    event = db.scalar(select(Event).where(Event.id == event_id, Event.user_id == user.id))
    if event is None:
        raise HTTPException(404, "Event not found")
    db.delete(event)
    db.commit()
    return {"deleted": True}

@router.post("/events/{event_id}/skip")
def set_skip(event_id: int, body: SkipInput, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    event = db.scalar(select(Event).where(Event.id == event_id, Event.user_id == user.id))
    if event is None:
        raise HTTPException(404, "Event not found")
    dates = set(json.loads(event.skipped_dates or "[]"))
    dates.add(body.date) if body.skipped else dates.discard(body.date)
    event.skipped_dates = json.dumps(sorted(dates))
    db.commit()
    return {"event_id": event.id, "date": body.date, "skipped": body.skipped}
