# Backend

FastAPI API backed by PostgreSQL.

Start PostgreSQL from the repository root:

```bash
docker compose -f infra/compose.yaml up -d postgres
```

PostgreSQL listens on `127.0.0.1:5433` and stores its data in a Docker volume. Configure `DATABASE_URL` in the environment. Schema changes are explicit: run `python -m alembic upgrade head` from `app/backend/` before starting or upgrading the API. The initial migration targets an empty database; it does not migrate earlier experimental databases. Back up and verify any database before applying migrations.

Provision an individual administrator after migration with `python create_admin.py USERNAME --role operator` (or `--role viewer`), entering a password interactively. Viewer accounts are read-only; operator accounts can modify data. Admin requests are audited without storing request bodies. Access tokens expire after eight hours. Protect the admin endpoint with HTTPS and network controls.

Run the API from `app/backend/`:

```bash
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

`POST /auth/verify` requires `age_confirmed: true` and `legal_policy_version: "2.1"`; successful logins record the latest age confirmation and accepted policy version. Deploy the matching mobile client and API together. `/ready` returns HTTP 503 when the database is unavailable or its migration revision is out of date. Production startup rejects weak JWT secrets, wildcard CORS, and a configured development OTP.

The mobile app's “纪灵” chat uses a replaceable LangChain provider configured for Alibaba Cloud Model Studio's `qwen3.8-flash`. The system prompt, Skills, and MCP servers are managed centrally by the backend. Set `AGENT_SYSTEM_PROMPT` and `AGENT_MCP_CONNECTIONS_JSON` in the backend environment; place backend-owned `SKILL.md` files under `app/agent/skills/` or set `AGENT_SKILLS_DIR`. Users have no API or mobile controls to edit this configuration. Conversation SSE emits content, reasoning, tool lifecycle, completion and error events. Message metadata stores reasoning fragments and tool call IDs; tool lifecycle records are persisted for review. Configure `DASHSCOPE_API_KEY` and the `QWEN_*` settings in the backend environment. Each conversation retains its existing session-scoped memory mode and summary behavior.

## Structure

- `app/routers/` contains HTTP endpoints grouped by feature.
- `app/agent/` contains the provider boundary, prompt/Skill assembly, Agent runner and streaming service.
- `app/chat_memory.py` owns conversation context accounting and compaction.
- `app/models.py` and `app/schemas.py` define persistence and API contracts.
- `migrations/` contains the versioned schema; deploy migrations separately before starting API instances.
