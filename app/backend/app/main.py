from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .database import SessionLocal
from .models import AdminAudit
from .routers import admin, agent, auth, chat, events, system, todos

app = FastAPI(title="ChronoFlow API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",")],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware('http')
async def audit_admin_requests(request, call_next):
    response = await call_next(request)
    admin_id = getattr(request.state, 'admin_id', None)
    if admin_id is not None and request.url.path.startswith('/admin/'):
        with SessionLocal.begin() as db:
            db.add(AdminAudit(admin_id=admin_id, method=request.method, path=request.url.path[:250], status=response.status_code))
    return response

for router in (system.router, auth.router, chat.router, agent.router, events.router, todos.router, admin.router):
    app.include_router(router)
