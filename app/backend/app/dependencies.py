from __future__ import annotations

import jwt
from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session
from .config import settings
from .database import db_session
from .models import User, AdminAccount

def user_from_token(authorization: str | None = Header(default=None), db: Session = Depends(db_session)) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Missing bearer token")
    try:
        payload = jwt.decode(authorization.split(" ", 1)[1], settings.jwt_secret, algorithms=["HS256"])
        if payload.get("type") == "admin":
            raise ValueError("wrong token type")
        user = db.get(User, int(payload["sub"]))
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, "Invalid token")
    if user is None:
        raise HTTPException(401, "User not found")
    if user.disabled:
        raise HTTPException(403, "Account disabled")
    return user

def admin_guard(request: Request, authorization: str | None = Header(default=None), db: Session = Depends(db_session)) -> AdminAccount:
    if not authorization or not authorization.startswith('Bearer '):
        raise HTTPException(401, '请先登录管理后台')
    try:
        payload = jwt.decode(authorization[7:], settings.jwt_secret, algorithms=['HS256'])
        if payload.get('type') != 'admin': raise ValueError('wrong token type')
        admin = db.get(AdminAccount, int(payload['sub']))
    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(401, '管理员登录已失效')
    if not admin or admin.disabled:
        raise HTTPException(401, '管理员登录已失效')
    request.state.admin_id = admin.id
    return admin

def admin_operator(admin: AdminAccount = Depends(admin_guard)) -> AdminAccount:
    if admin.role != 'operator':
        raise HTTPException(403, '当前账号没有修改权限')
    return admin
