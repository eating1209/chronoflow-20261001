from __future__ import annotations

import hashlib
import hmac
import json
import logging
import re
import secrets
import smtplib
import time
import base64
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from functools import lru_cache
from typing import Any
from urllib.parse import quote

import jwt
import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..challenges import issue, verify
from ..database import db_session
from ..dependencies import user_from_token
from ..models import AgentToolCallAudit, EmailBinding, RealNameVerification, User
from ..schemas import EmailCodeRequest, EmailCodeVerify, NicknameUpdate, OTPRequest, OTPVerify, PhoneChangeCodeRequest, PhoneChangeVerify, RealNameInput

router = APIRouter()

@lru_cache(maxsize=1)
def aliyun_sms_client():
    from alibabacloud_dysmsapi20170525.client import Client
    from alibabacloud_tea_openapi import models as open_api_models

    config = open_api_models.Config(
        access_key_id=settings.aliyun_sms_access_key_id,
        access_key_secret=settings.aliyun_sms_access_key_secret,
    )
    config.endpoint = "dysmsapi.aliyuncs.com"
    return Client(config)

def send_login_code(phone: str, code: str) -> None:
    from alibabacloud_dysmsapi20170525 import models as sms_models
    from alibabacloud_tea_util import models as util_models

    request = sms_models.SendSmsRequest(
        phone_numbers=phone,
        sign_name=settings.aliyun_sms_sign_name,
        template_code=settings.aliyun_sms_template_code,
        template_param=json.dumps({"code": code}, ensure_ascii=False),
    )
    try:
        response = aliyun_sms_client().send_sms_with_options(request, util_models.RuntimeOptions())
        if getattr(getattr(response, "body", None), "code", None) != "OK":
            raise RuntimeError("SMS provider did not accept the request")
    except Exception as exc:
        logging.warning("SMS provider request failed: %s", type(exc).__name__)
        raise HTTPException(502, "短信发送失败，请稍后重试") from exc

@router.post("/auth/request-code")
def request_code(body: OTPRequest, request: Request):
    configured = settings.sms_provider.lower() == "aliyun"
    if configured and not all((settings.aliyun_sms_access_key_id, settings.aliyun_sms_access_key_secret, settings.aliyun_sms_sign_name, settings.aliyun_sms_template_code)):
        raise HTTPException(503, "短信服务配置不完整")
    if not configured and settings.app_env != "development":
        raise HTTPException(503, "SMS provider is not configured")
    code = f"{secrets.randbelow(1_000_000):06d}" if configured else settings.dev_otp
    issue('sms', body.phone, request.client.host if request.client else 'unknown', code)
    if configured:
        send_login_code(body.phone, code)
        return {"message": "验证码已发送"}
    return {"message": "Development code ready", "development_code": code}

@router.post('/auth/phone-change/request-code')
def request_phone_change_code(body: PhoneChangeCodeRequest, request: Request, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    phone = body.phone.strip()
    if body.target == 'current':
        if phone != user.phone:
            raise HTTPException(400, '当前手机号不匹配')
        kind, subject = 'phone-change-current', f'{user.id}:{phone}'
    else:
        if phone == user.phone:
            raise HTTPException(400, '新手机号与当前手机号相同')
        if db.scalar(select(User.id).where(User.phone == phone)):
            raise HTTPException(409, '该手机号已绑定其他账号')
        kind, subject = 'phone-change-new', f'{user.id}:{phone}'
    configured = settings.sms_provider.lower() == 'aliyun'
    if configured and not all((settings.aliyun_sms_access_key_id, settings.aliyun_sms_access_key_secret, settings.aliyun_sms_sign_name, settings.aliyun_sms_template_code)):
        raise HTTPException(503, '短信服务配置不完整')
    if not configured and settings.app_env != 'development':
        raise HTTPException(503, '短信服务尚未配置')
    code = f'{secrets.randbelow(1_000_000):06d}' if configured else settings.dev_otp
    issue(kind, subject, request.client.host if request.client else 'unknown', code)
    if configured:
        send_login_code(phone, code)
        return {'message': '验证码已发送'}
    return {'message': '开发验证码已生成', 'development_code': code}

@router.post('/auth/phone-change/verify')
def verify_phone_change(body: PhoneChangeVerify, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    phone = body.phone.strip()
    if phone == user.phone:
        raise HTTPException(400, '新手机号与当前手机号相同')
    if db.scalar(select(User.id).where(User.phone == phone)):
        raise HTTPException(409, '该手机号已绑定其他账号')
    verify('phone-change-current', f'{user.id}:{user.phone}', body.current_code)
    verify('phone-change-new', f'{user.id}:{phone}', body.new_code)
    user.phone = phone
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, '该手机号已绑定其他账号') from exc
    return {'phone': user.phone, 'changed': True}

@router.post("/auth/verify")
def verify_code(body: OTPVerify, db: Session = Depends(db_session)):
    if not body.age_confirmed or body.legal_policy_version != "2.1":
        raise HTTPException(400, "请确认已年满18周岁并同意当前用户协议和隐私政策")
    verify('sms', body.phone, body.code)
    user = db.scalar(select(User).where(User.phone == body.phone))
    if user is None:
        user = User(phone=body.phone)
        db.add(user)
        db.commit()
        db.refresh(user)
    if user.disabled:
        raise HTTPException(403, "Account disabled")
    accepted_at = datetime.now(timezone.utc)
    user.age_confirmed_at = accepted_at
    user.legal_policy_version = body.legal_policy_version
    user.legal_policy_accepted_at = accepted_at
    db.commit()
    token = jwt.encode({"sub": str(user.id), "exp": datetime.now(timezone.utc) + timedelta(days=30)}, settings.jwt_secret, algorithm="HS256")
    return {"access_token": token, "token_type": "bearer", "user": {"id": user.id, "phone": user.phone}}

@router.get("/auth/me")
def me(user: User = Depends(user_from_token)):
    real_name = None
    id_number_masked = None
    verification = user.real_name
    if verification and verification.verified and verification.encrypted_name and verification.encrypted_id_number:
        try:
            key = realname_crypto_key()
            real_name = key.decrypt(verification.encrypted_name.encode("ascii")).decode("utf-8")
            id_number = key.decrypt(verification.encrypted_id_number.encode("ascii")).decode("ascii")
            id_number_masked = f"{id_number[:3]}{'*' * max(0, len(id_number) - 7)}{id_number[-4:]}"
        except Exception:
            logging.exception("Could not decrypt verified identity details for user %s", user.id)
    return {
        "id": user.id,
        "phone": user.phone,
        "nickname": user.nickname or f'{user.phone[-4:]}用户',
        "nickname_change_available_at": (user.nickname_updated_at + timedelta(days=3)).isoformat() if user.nickname_updated_at else None,
        "email": user.email_binding.email if user.email_binding else None,
        "real_name_verified": bool(user.real_name and user.real_name.verified),
        "real_name_configured": realname_configured(),
        "real_name_status": "verified" if user.real_name and user.real_name.verified else ("pending" if user.real_name and user.real_name.certify_id else "unverified"),
        "real_name": real_name,
        "real_name_id_number_masked": id_number_masked,
    }

@router.patch('/auth/profile/nickname')
def update_nickname(body: NicknameUpdate, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    now = datetime.now(timezone.utc)
    current_nickname = user.nickname or f'{user.phone[-4:]}用户'
    if body.nickname == current_nickname:
        available_at = user.nickname_updated_at.replace(tzinfo=user.nickname_updated_at.tzinfo or timezone.utc) + timedelta(days=3) if user.nickname_updated_at else None
        return {'nickname': current_nickname, 'nickname_change_available_at': available_at.isoformat() if available_at else None}
    if user.nickname_updated_at:
        available_at = user.nickname_updated_at.replace(tzinfo=user.nickname_updated_at.tzinfo or timezone.utc) + timedelta(days=3)
        if now < available_at:
            raise HTTPException(429, f'昵称每 3 天可修改一次，请在 {available_at.isoformat()} 后再试')
    user.nickname = body.nickname
    user.nickname_updated_at = now
    db.commit()
    return {'nickname': user.nickname, 'nickname_change_available_at': (now + timedelta(days=3)).isoformat()}

@router.delete("/auth/account")
def delete_account(user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    account = db.scalar(select(User).where(User.id == user.id))
    if account is None:
        raise HTTPException(404, "账号不存在")
    # Audit rows are not represented as a cascading ORM relationship.
    db.execute(delete(AgentToolCallAudit).where(AgentToolCallAudit.user_id == account.id))
    db.delete(account)
    db.commit()
    return {"ok": True}

def realname_configured() -> bool:
    return bool(
        settings.aliyun_cloudauth_access_key_id
        and settings.aliyun_cloudauth_access_key_secret
        and settings.aliyun_cloudauth_scene_id
        and settings.realname_data_key
    )

def send_email_code(email: str, code: str) -> None:
    subject = "时纪流邮箱验证码"
    content = f"您的邮箱绑定验证码是：{code}，5 分钟内有效。若非本人操作，请忽略此邮件。"
    try:
        if settings.mail_provider.lower() in {"aliyun", "directmail", "aliyun_directmail"}:
            params = {
                "AccessKeyId": settings.aliyun_dm_access_key_id,
                "AccountName": settings.aliyun_dm_account_name,
                "Action": "SingleSendMail",
                "AddressType": "1",
                "Format": "JSON",
                "RegionId": "cn-hangzhou",
                "ReplyToAddress": "true",
                "SignatureMethod": "HMAC-SHA1",
                "SignatureNonce": str(uuid.uuid4()),
                "SignatureVersion": "1.0",
                "Subject": subject,
                "TextBody": content,
                "Timestamp": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "ToAddress": email,
                "Version": "2015-11-23",
            }
            if settings.aliyun_dm_from_alias:
                params["FromAlias"] = settings.aliyun_dm_from_alias
            canonical = "&".join(
                f"{quote(key, safe='-_.~')}={quote(value, safe='-_.~')}"
                for key, value in sorted(params.items())
            )
            string_to_sign = f"POST&%2F&{quote(canonical, safe='-_.~')}"
            signature = hmac.new(
                f"{settings.aliyun_dm_access_key_secret}&".encode("utf-8"),
                string_to_sign.encode("utf-8"),
                hashlib.sha1,
            ).digest()
            params["Signature"] = base64.b64encode(signature).decode("ascii")
            response = httpx.post("https://dm.aliyuncs.com/", data=params, timeout=10)
            response.raise_for_status()
            result = response.json()
            if result.get("Code") or not result.get("RequestId"):
                raise RuntimeError("DirectMail did not accept the request")
        else:
            message = EmailMessage()
            message["Subject"] = subject
            message["From"] = settings.email_from or settings.email_smtp_username
            message["To"] = email
            message.set_content(content)
            with smtplib.SMTP(settings.email_smtp_host, settings.email_smtp_port, timeout=10) as smtp:
                if settings.email_use_starttls:
                    smtp.starttls()
                if settings.email_smtp_username:
                    smtp.login(settings.email_smtp_username, settings.email_smtp_password)
                smtp.send_message(message)
    except Exception as exc:
        logging.warning("Email verification delivery failed: %s", type(exc).__name__)
        raise HTTPException(502, "验证码邮件发送失败，请稍后重试") from exc


def email_delivery_configured() -> bool:
    if settings.mail_provider.lower() in {"aliyun", "directmail", "aliyun_directmail"}:
        return bool(
            settings.aliyun_dm_access_key_id
            and settings.aliyun_dm_access_key_secret
            and settings.aliyun_dm_account_name
        )
    return bool(settings.email_smtp_host and (settings.email_from or settings.email_smtp_username))

@router.post("/auth/email/request-code")
def request_email_code(body: EmailCodeRequest, request: Request, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    email = body.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "请输入有效的邮箱地址")
    bound = db.scalar(select(EmailBinding).where(EmailBinding.email == email))
    if bound:
        raise HTTPException(409, "该邮箱已绑定账号")
    configured = email_delivery_configured()
    if not configured and settings.app_env != "development":
        raise HTTPException(503, "邮箱服务尚未配置")
    code = f"{secrets.randbelow(1_000_000):06d}" if configured else settings.dev_otp
    issue('email', f'{user.id}:{email}', request.client.host if request.client else 'unknown', code)
    if configured:
        send_email_code(email, code)
        return {"message": "验证码已发送"}
    return {"message": "开发验证码已生成", "development_code": code}

@router.post("/auth/email/verify")
def verify_email_code(body: EmailCodeVerify, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    email = body.email.strip().lower()
    verify('email', f'{user.id}:{email}', body.code)
    bound = db.scalar(select(EmailBinding).where(EmailBinding.email == email))
    if bound and bound.user_id != user.id:
        raise HTTPException(409, "该邮箱已绑定其他账号")
    if user.email_binding:
        db.delete(user.email_binding)
        db.flush()
    user.email_binding = EmailBinding(email=email)
    db.commit()
    return {"email": email, "verified": True}

def realname_crypto_key():
    if not settings.realname_data_key:
        raise HTTPException(503, "实名认证安全密钥尚未配置")
    try:
        from cryptography.fernet import Fernet
        return Fernet(settings.realname_data_key.encode("ascii"))
    except Exception as exc:
        raise HTTPException(503, "实名认证安全密钥配置无效") from exc

def cloudauth_client():
    from alibabacloud_cloudauth20190307.client import Client
    from alibabacloud_tea_openapi import models as open_api_models
    config = open_api_models.Config(
        access_key_id=settings.aliyun_cloudauth_access_key_id,
        access_key_secret=settings.aliyun_cloudauth_access_key_secret,
        endpoint=settings.aliyun_cloudauth_endpoint,
    )
    return Client(config)

def valid_cn_id_number(value: str) -> bool:
    if not re.fullmatch(r"\d{17}[0-9X]", value):
        return False
    try:
        datetime.strptime(value[6:14], "%Y%m%d")
    except ValueError:
        return False
    weights = (7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2)
    check_codes = "10X98765432"
    return check_codes[sum(int(value[index]) * weight for index, weight in enumerate(weights)) % 11] == value[-1]

@router.post("/auth/realname")
def start_realname(body: RealNameInput, user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    if not realname_configured():
        raise HTTPException(503, "实名认证服务尚未配置")
    name = body.real_name.strip()
    id_number = body.id_number.strip().upper()
    if not valid_cn_id_number(id_number):
        raise HTTPException(422, "请输入有效的 18 位身份证号码")
    if not body.meta_info or len(json.dumps(body.meta_info)) > 4096:
        raise HTTPException(422, "无法获取设备认证信息，请重试")
    key = realname_crypto_key()
    fingerprint_key = hashlib.sha256(settings.realname_data_key.encode("ascii")).digest()
    fingerprint = hmac.new(fingerprint_key, id_number.encode("ascii"), hashlib.sha256).hexdigest()
    existing = db.scalar(select(RealNameVerification).where(RealNameVerification.id_fingerprint == fingerprint, RealNameVerification.user_id != user.id))
    if existing:
        raise HTTPException(409, "该身份信息已用于其他账号实名认证")
    verification = user.real_name
    if verification and verification.verified:
        raise HTTPException(409, "当前账号已完成实名认证")
    if verification and verification.certify_id:
        last_update = verification.updated_at
        if last_update.tzinfo is None:
            last_update = last_update.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) - last_update < timedelta(minutes=30):
            raise HTTPException(409, "已有实名认证正在处理中，请先查询结果")
    try:
        from alibabacloud_cloudauth20190307 import models as cloudauth_models
        from alibabacloud_tea_util import models as util_models
        order_no = secrets.token_hex(16)
        request = cloudauth_models.InitFaceVerifyRequest(
            scene_id=settings.aliyun_cloudauth_scene_id,
            outer_order_no=order_no,
            product_code="ID_PRO",
            model="MOVE_ACTION",
            cert_type="IDENTITY_CARD",
            cert_name=name,
            cert_no=id_number,
            return_url=settings.realname_return_url,
            meta_info=json.dumps(body.meta_info, ensure_ascii=False),
            user_id=str(user.id),
        )
        runtime = util_models.RuntimeOptions()
        runtime.read_timeout = 10000
        runtime.connect_timeout = 10000
        response = cloudauth_client().init_face_verify_with_options(request, runtime)
        result = response.body.result_object if response and response.body else None
        if not response or str(response.body.code) != "200" or not result or not result.certify_id or not result.certify_url:
            raise RuntimeError("CloudAuth rejected initialization")
    except HTTPException:
        raise
    except Exception as exc:
        logging.warning("CloudAuth initialization failed: %s", type(exc).__name__)
        raise HTTPException(502, "实名认证暂时无法发起，请稍后重试") from exc
    if verification is None:
        verification = RealNameVerification(user_id=user.id)
        db.add(verification)
    verification.certify_id = result.certify_id
    verification.encrypted_name = key.encrypt(name.encode("utf-8")).decode("ascii")
    verification.encrypted_id_number = key.encrypt(id_number.encode("ascii")).decode("ascii")
    verification.id_fingerprint = fingerprint
    verification.verified = False
    db.commit()
    return {"certify_id": result.certify_id, "certify_url": result.certify_url, "return_url": settings.realname_return_url, "status": "pending"}

@router.get("/auth/realname/result")
def realname_result(user: User = Depends(user_from_token), db: Session = Depends(db_session)):
    verification = user.real_name
    if verification is None or not verification.certify_id:
        return {"status": "unverified", "verified": False, "message": "尚未发起实名认证"}
    if verification.verified:
        return {"status": "verified", "verified": True, "message": "实名认证已完成"}
    if not realname_configured():
        raise HTTPException(503, "实名认证服务尚未配置")
    try:
        from alibabacloud_cloudauth20190307 import models as cloudauth_models
        from alibabacloud_tea_util import models as util_models
        request = cloudauth_models.DescribeFaceVerifyRequest(
            scene_id=settings.aliyun_cloudauth_scene_id,
            certify_id=verification.certify_id,
        )
        runtime = util_models.RuntimeOptions()
        runtime.read_timeout = 10000
        runtime.connect_timeout = 10000
        response = cloudauth_client().describe_face_verify_with_options(request, runtime)
        result = response.body.result_object if response and response.body else None
        if not response or str(response.body.code) != "200" or not result:
            raise RuntimeError("CloudAuth result unavailable")
        passed = str(result.passed or "").upper()
        if passed == "T":
            verification.verified = True
            verification.updated_at = datetime.now(timezone.utc)
            db.commit()
            return {"status": "verified", "verified": True, "message": "实名认证已完成"}
        if passed == "F":
            verification.certify_id = None
            verification.encrypted_name = None
            verification.encrypted_id_number = None
            verification.id_fingerprint = None
            db.commit()
            return {"status": "unverified", "verified": False, "message": "本次认证未通过，请重新提交"}
        return {"status": "pending", "verified": False, "message": "认证处理中，请稍后查询"}
    except HTTPException:
        raise
    except Exception as exc:
        logging.warning("CloudAuth result query failed: %s", type(exc).__name__)
        raise HTTPException(502, "暂时无法查询认证结果，请稍后重试") from exc
