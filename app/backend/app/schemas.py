from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from .models import Event

class OTPRequest(BaseModel):
    phone: str = Field(min_length=6, max_length=32)

class OTPVerify(OTPRequest):
    code: str = Field(min_length=4, max_length=10)
    age_confirmed: bool
    legal_policy_version: str = Field(min_length=1, max_length=32)

class PhoneChangeCodeRequest(BaseModel):
    phone: str = Field(min_length=6, max_length=32)
    target: Literal['current', 'new']

class PhoneChangeVerify(BaseModel):
    phone: str = Field(min_length=6, max_length=32)
    current_code: str = Field(min_length=4, max_length=10)
    new_code: str = Field(min_length=4, max_length=10)

class NicknameUpdate(BaseModel):
    nickname: str = Field(min_length=1, max_length=40)

    @field_validator('nickname')
    @classmethod
    def trim_nickname(cls, value: str):
        value = value.strip()
        if not value or len(value) > 20:
            raise ValueError('昵称长度须为 1 到 20 个字符')
        return value

class EmailCodeRequest(BaseModel):
    email: str = Field(min_length=5, max_length=320)

class EmailCodeVerify(EmailCodeRequest):
    code: str = Field(min_length=4, max_length=10)

class RealNameInput(BaseModel):
    real_name: str = Field(min_length=2, max_length=40, alias="realName")
    id_number: str = Field(min_length=18, max_length=18, alias="idNumber")
    meta_info: dict[str, Any] = Field(alias="metaInfo")

    model_config = ConfigDict(populate_by_name=True)

class RecurrenceInput(BaseModel):
    interval: int = Field(ge=1, le=10000)
    unit: Literal['day', 'week', 'month', 'year']
    end_type: Literal['date', 'count']
    end_value: str | int

    @model_validator(mode='after')
    def validate_end(self):
        if self.end_type == 'date':
            if not isinstance(self.end_value, str):
                raise ValueError('结束日期无效')
            try:
                date.fromisoformat(self.end_value)
            except ValueError as exc:
                raise ValueError('结束日期无效') from exc
        elif isinstance(self.end_value, bool) or not isinstance(self.end_value, int) or not 1 <= self.end_value <= 10000:
            raise ValueError('重复次数必须为 1 到 10000')
        return self


class EventInput(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    start_at: str
    notes: str | None = None
    place_name: str = Field(min_length=1, max_length=200)
    address: str | None = None
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    recurrence: RecurrenceInput | None = None
    reminder_minutes: int | None = Field(default=None, ge=0, le=525600)

    @field_validator('start_at')
    @classmethod
    def validate_start(cls, value: str):
        try:
            parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
        except ValueError as exc:
            raise ValueError('日期时间无效') from exc
        if parsed.tzinfo is None or parsed.utcoffset() is None:
            raise ValueError('日期时间必须包含时区')
        return value

    @field_validator('title', 'place_name')
    @classmethod
    def nonempty(cls, value: str | None):
        if not value or not value.strip():
            raise ValueError('不能为空')
        return value.strip()

class TodoInput(BaseModel):
    title: str = Field(min_length=1, max_length=300)
    completed: bool = False

class TodoUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    completed: bool | None = None

class SkipInput(BaseModel):
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    skipped: bool = True

class ChatInput(BaseModel):
    conversation_id: int | None = None
    message: str = Field(min_length=1, max_length=4000)

class ChatOutput(BaseModel):
    reply: str

class ChatConversationOut(BaseModel):
    id: int
    title: str
    updated_at: datetime
    message_count: int
    context_tokens: int
    context_window_tokens: int
    context_usage_percent: float
    compacted_message_count: int
    last_compacted_at: datetime | None

class ChatMessageOut(BaseModel):
    id: int
    role: str
    content: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime

class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    title: str
    start_at: str
    notes: str | None
    place_name: str | None
    address: str | None
    latitude: float | None
    longitude: float | None
    recurrence: dict[str, Any] | None
    reminder_minutes: int | None
    skipped_dates: list[str]

class TodoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: int
    title: str
    completed: bool

def event_out(event: Event) -> EventOut:
    values = {key: getattr(event, key) for key in ("id", "user_id", "title", "start_at", "notes", "place_name", "address", "latitude", "longitude", "reminder_minutes")}
    values["recurrence"] = json.loads(event.recurrence) if event.recurrence else None
    values["skipped_dates"] = json.loads(event.skipped_dates or "[]")
    return EventOut(**values)
