"""Database-backed, atomic verification challenges and send limits."""
from __future__ import annotations

import hashlib
import hmac
import time
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException
from sqlalchemy import delete, func, select, text
from .config import settings
from .database import SessionLocal
from .models import VerificationChallenge, VerificationSend


def _digest(value: str) -> str:
    return hmac.new(settings.jwt_secret.encode(), value.encode(), hashlib.sha256).hexdigest()


def _lock(db, value: str) -> None:
    if db.bind.dialect.name == 'postgresql':
        key = int.from_bytes(hashlib.sha256(value.encode()).digest()[:8], 'big', signed=True)
        db.execute(text('SELECT pg_advisory_xact_lock(:key)'), {'key': key})


def issue(kind: str, subject: str, ip: str, code: str) -> None:
    now = datetime.now(timezone.utc)
    subject_key, ip_key = _digest(f'{kind}:{subject}'), _digest(ip)
    with SessionLocal.begin() as db:
        # Global ordering prevents deadlocks when requests share a target or address.
        for key in sorted((f'ip:{ip_key}', f'subject:{subject_key}')):
            _lock(db, key)
        db.execute(delete(VerificationSend).where(VerificationSend.sent_at < now - timedelta(hours=1)))
        latest = db.scalar(select(func.max(VerificationSend.sent_at)).where(VerificationSend.subject_key == subject_key))
        if latest and (now - latest.replace(tzinfo=latest.tzinfo or timezone.utc)).total_seconds() < 60:
            raise HTTPException(429, '请稍后再获取验证码')
        count = db.scalar(select(func.count()).select_from(VerificationSend).where(VerificationSend.ip_key == ip_key)) or 0
        if count >= 10:
            raise HTTPException(429, '请求过于频繁，请稍后再试')
        db.execute(delete(VerificationChallenge).where(VerificationChallenge.subject_key == subject_key))
        db.add(VerificationChallenge(subject_key=subject_key, code_hash=_digest(f'{subject_key}:{code}'), expires_at=now + timedelta(minutes=5), attempts=0))
        db.add(VerificationSend(subject_key=subject_key, ip_key=ip_key, sent_at=now))


def verify(kind: str, subject: str, code: str) -> None:
    subject_key = _digest(f'{kind}:{subject}')
    error = None
    with SessionLocal.begin() as db:
        _lock(db, f'subject:{subject_key}')
        challenge = db.get(VerificationChallenge, subject_key)
        now = datetime.now(timezone.utc)
        if not challenge or challenge.expires_at.replace(tzinfo=challenge.expires_at.tzinfo or timezone.utc) <= now:
            if challenge: db.delete(challenge)
            error = (401, '验证码无效或已过期')
        elif challenge.attempts >= 5:
            db.delete(challenge)
            error = (429, '验证码尝试次数过多，请重新获取')
        elif not hmac.compare_digest(challenge.code_hash, _digest(f'{subject_key}:{code}')):
            challenge.attempts += 1
            error = (401, '验证码错误')
        else:
            db.delete(challenge)
    if error:
        raise HTTPException(*error)

def limit_admin_login(username: str, ip: str) -> None:
    now = datetime.now(timezone.utc)
    subject_key, ip_key = _digest(f'admin-login:{username.lower()}'), _digest(f'admin-login:{ip}')
    with SessionLocal.begin() as db:
        for key in sorted((f'ip:{ip_key}', f'subject:{subject_key}')):
            _lock(db, key)
        since = now - timedelta(minutes=15)
        subject_count = db.scalar(select(func.count()).select_from(VerificationSend).where(VerificationSend.subject_key == subject_key, VerificationSend.sent_at >= since)) or 0
        ip_count = db.scalar(select(func.count()).select_from(VerificationSend).where(VerificationSend.ip_key == ip_key, VerificationSend.sent_at >= since)) or 0
        if subject_count >= 10 or ip_count >= 30:
            raise HTTPException(429, '登录尝试过于频繁，请稍后重试')
        db.add(VerificationSend(subject_key=subject_key, ip_key=ip_key, sent_at=now))
