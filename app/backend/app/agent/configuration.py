from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

import yaml

from ..config import settings

DEFAULT_PROMPT_CONTENT = "你是时纪流里的纪灵。请用自然、友善、清楚的简体中文回答，并优先帮助用户理解和整理信息。"
ASSISTANT_IDENTITY_PROMPT = "产品身份约定：你是时纪流 App 的 AI 助手纪灵。用户询问你的名字时，请回答纪灵；不要再使用旧名称。"
MANDATORY_PROMPT = (
    "You are a helpful assistant. Use tools only when useful, "
    "and never invent tool results. Before any time-based query, call get_current_time first "
    "and use its returned timestamp."
)
SKILL_FRONTMATTER = re.compile(r"^---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|$)", re.DOTALL)
SKILL_NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass(frozen=True, slots=True)
class SelectedSkill:
    name: str
    description: str
    content: str


def build_agent_prompt() -> tuple[str, tuple[SelectedSkill, ...]]:
    prompt = settings.agent_system_prompt.strip() or DEFAULT_PROMPT_CONTENT
    skills = load_backend_skills()
    sections = [MANDATORY_PROMPT, "后端统一系统提示词：\n" + prompt, ASSISTANT_IDENTITY_PROMPT]
    if skills:
        catalog = "\n".join(f"- **{skill.name}**: {skill.description}" for skill in skills)
        sections.append(
            "## Available Skills\n" + catalog + "\n"
            "当任务匹配某个 Skill 时，必须先调用 load_skill 并传入它的 name，再按完整指令工作。"
            "不要声称加载过没有调用的 Skill。"
        )
    return "\n\n".join(sections), skills


def load_backend_skills() -> tuple[SelectedSkill, ...]:
    configured_dir = settings.agent_skills_dir.strip()
    root = Path(configured_dir).expanduser() if configured_dir else Path(__file__).with_name("skills")
    if not root.is_dir():
        return ()

    skills: list[SelectedSkill] = []
    for path in sorted(root.rglob("SKILL.md")):
        content = path.read_text(encoding="utf-8").strip()
        match = SKILL_FRONTMATTER.match(content)
        if match is None:
            raise ValueError(f"Backend Skill must start with YAML frontmatter: {path}")
        metadata = yaml.safe_load(match.group(1))
        if not isinstance(metadata, Mapping):
            raise ValueError(f"Backend Skill frontmatter must be a mapping: {path}")
        name, description = metadata.get("name"), metadata.get("description")
        if not isinstance(name, str) or not SKILL_NAME.fullmatch(name.strip()) or len(name.strip()) > 64:
            raise ValueError(f"Backend Skill name is invalid: {path}")
        if not isinstance(description, str) or not description.strip() or len(description.strip()) > 1024:
            raise ValueError(f"Backend Skill description is invalid: {path}")
        skills.append(SelectedSkill(name.strip(), description.strip(), content))
    return tuple(skills)


def load_backend_mcp_servers() -> dict[str, dict[str, str]]:
    try:
        configured = json.loads(settings.agent_mcp_connections_json)
    except json.JSONDecodeError as exc:
        raise ValueError("AGENT_MCP_CONNECTIONS_JSON must contain a JSON array") from exc
    if not isinstance(configured, list):
        raise ValueError("AGENT_MCP_CONNECTIONS_JSON must contain a JSON array")

    servers: dict[str, dict[str, str]] = {}
    for index, item in enumerate(configured):
        if not isinstance(item, Mapping) or item.get("enabled", True) is False:
            continue
        name, url = item.get("name"), item.get("url")
        transport = item.get("transport", "streamable_http")
        parsed = urlsplit(url.strip()) if isinstance(url, str) else None
        if (
            not isinstance(name, str) or not name.strip()
            or parsed is None or parsed.scheme not in {"http", "https"} or not parsed.hostname
            or parsed.username or parsed.password
            or transport not in {"sse", "streamable_http"}
        ):
            raise ValueError(f"Invalid backend-managed MCP connection at index {index}")
        safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", name.strip()).strip("_") or str(index)
        key = f"mcp_{index}_{safe_name}"
        servers[key] = {
            "transport": "http" if transport == "streamable_http" else "sse",
            "url": url.strip(),
        }
    return servers
