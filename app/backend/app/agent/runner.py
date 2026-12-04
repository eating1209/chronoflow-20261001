from __future__ import annotations

import json
from collections.abc import AsyncIterator, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from langchain.agents import create_agent
from langchain_core.tools import StructuredTool
from langchain_mcp_adapters.client import MultiServerMCPClient
from .configuration import SelectedSkill, load_backend_mcp_servers
from .provider import LlmProvider


@dataclass(frozen=True, slots=True)
class AgentRequest:
    messages: Sequence[Mapping[str, object]]
    system_prompt: str
    skills: Sequence[SelectedSkill]


@dataclass(frozen=True, slots=True)
class ContentDelta:
    delta: str


@dataclass(frozen=True, slots=True)
class ReasoningDelta:
    delta: str


@dataclass(frozen=True, slots=True)
class ToolCallEvent:
    id: str
    name: str
    status: str
    input: object | None = None
    output: object | None = None


AgentEvent = ContentDelta | ReasoningDelta | ToolCallEvent


class LangChainAgentRunner:
    def __init__(self, provider: LlmProvider) -> None:
        self._provider = provider

    async def stream(self, request: AgentRequest) -> AsyncIterator[AgentEvent]:
        agent = await self._build_agent(request)
        async for event in agent.astream_events({"messages": list(request.messages)}, version="v2"):
            name = str(event.get("name") or "tool")
            event_type = event.get("event")
            data = event.get("data") if isinstance(event.get("data"), dict) else {}
            run_id = str(event.get("run_id") or f"tool_{uuid4().hex}")
            if event_type in {"on_tool_start", "on_tool_end", "on_tool_error"}:
                status = {"on_tool_start": "started", "on_tool_end": "completed", "on_tool_error": "failed"}[event_type]
                output = data.get("output", data.get("error"))
                yield ToolCallEvent(run_id, name, status, data.get("input"), output)
            elif event_type == "on_chat_model_stream" or (event_type == "on_chain_stream" and name == "model"):
                chunk = data.get("chunk")
                content = _content_text(chunk)
                reasoning = _reasoning_text(chunk)
                if content:
                    yield ContentDelta(content)
                if reasoning:
                    yield ReasoningDelta(reasoning)

    async def invoke(self, request: AgentRequest) -> str:
        agent = await self._build_agent(request)
        result = await agent.ainvoke({"messages": list(request.messages)})
        return _content_text(result["messages"][-1])

    async def _build_agent(self, request: AgentRequest):
        mcp = load_backend_mcp_servers()
        tools: list[Any] = []
        tools.append(StructuredTool.from_function(
            func=_current_time,
            name="get_current_time",
            description="Return the current UTC time and Unix timestamp in milliseconds.",
        ))
        if request.skills:
            tools.append(_load_skill_tool(request.skills))
        if mcp:
            tools.extend(await MultiServerMCPClient(mcp, handle_tool_errors=False).get_tools())
        return create_agent(
            model=self._provider.create_chat_model(),
            tools=tools,
            system_prompt=request.system_prompt,
        )


def _current_time() -> dict[str, object]:
    now = datetime.now(timezone.utc)
    return {"iso8601": now.isoformat(), "unixMilliseconds": int(now.timestamp() * 1000)}


def _load_skill_tool(skills: Sequence[SelectedSkill]) -> StructuredTool:
    registry = {skill.name: skill for skill in skills}

    def load_skill(skill_name: str) -> str:
        skill = registry.get(skill_name.strip())
        return f"Loaded skill: {skill.name}\n\n{skill.content}" if skill else "Skill unavailable."

    return StructuredTool.from_function(
        func=load_skill,
        name="load_skill",
        description="Load the full instructions of a currently selected Skill by name.",
    )


def _content_text(value: object) -> str:
    content = getattr(value, "content", None)
    if isinstance(content, str):
        return content
    if isinstance(content, Sequence) and not isinstance(content, (str, bytes)):
        return "".join(
            item if isinstance(item, str) else str(item.get("text", ""))
            for item in content if isinstance(item, (str, Mapping))
        )
    if isinstance(value, Mapping):
        for key in ("chunk", "messages", "content"):
            if key in value:
                return _content_text(value[key])
    if isinstance(value, Sequence) and not isinstance(value, (str, bytes)):
        return "".join(_content_text(item) for item in value)
    return ""


def _reasoning_text(value: object) -> str:
    candidates = [value, getattr(value, "additional_kwargs", None)]
    for candidate in candidates:
        if isinstance(candidate, Mapping):
            for key in ("reasoning_content", "reasoning"):
                if isinstance(candidate.get(key), str):
                    return str(candidate[key])
    return ""


