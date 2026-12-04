from __future__ import annotations

from fastapi import APIRouter, HTTPException
from alembic.config import Config
from alembic.script import ScriptDirectory
from alembic.runtime.migration import MigrationContext
from pathlib import Path
from sqlalchemy import text


router = APIRouter()

@router.get("/health")
def health():
    return {"status": "ok"}


@router.get("/ready")
def ready():
    from ..database import engine

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
            current = set(MigrationContext.configure(connection).get_current_heads())
            config = Config(str(Path(__file__).resolve().parents[2] / 'alembic.ini'))
            expected = set(ScriptDirectory.from_config(config).get_heads())
            if current != expected:
                raise HTTPException(status_code=503, detail={"status": "degraded", "schema": "migration required"})
        database_ok = True
    except HTTPException:
        raise
    except Exception:
        database_ok = False
    if not database_ok:
        raise HTTPException(status_code=503, detail={"status": "degraded", "postgresql": {"ok": False}})
    return {"status": "ok", "postgresql": {"ok": True}}
