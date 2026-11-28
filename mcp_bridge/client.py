"""MCP client: connect to external MCP servers (from MCP_SERVERS in .env or a JSON file) and list/call tools.

python -m mcp_bridge.client                      # list tools of every server in MCP_SERVERS
python -m mcp_bridge.client --config mcp_servers.json
python -m mcp_bridge.client --server playwright --call browser_navigate --args '{"url": "https://example.com"}'

mcp_servers.json: [{"name": "playwright", "transport": "stdio", "command": "npx", "args": ["@playwright/mcp@latest"]},
                   {"name": "remote", "transport": "streamable-http", "url": "http://localhost:3001/mcp"}]
"""
from __future__ import annotations

import argparse
import asyncio
import json
from pathlib import Path

from mcp.client.client import Client
from mcp.client.stdio import StdioServerParameters

from config.settings import get_settings


def load_servers(config: Path | None) -> list[dict]:
    if config:
        return json.loads(config.read_text(encoding="utf-8"))
    return get_settings().parse_mcp_servers()


def _target(server: dict):
    if server["transport"] == "stdio":
        return StdioServerParameters(command=server["command"], args=server.get("args", []))
    return server["url"]


async def list_tools(server: dict) -> list[dict]:
    async with Client(_target(server)) as c:
        res = await c.list_tools()
        return [{"name": t.name, "description": (t.description or "").strip()} for t in res.tools]


async def call_tool(server: dict, tool: str, args: dict):
    async with Client(_target(server)) as c:
        return await c.call_tool(tool, args)


def as_langchain_tools(server: dict):
    """Wrap a server's tools as LangChain StructuredTools so LangGraph agents can use them."""
    from langchain_core.tools import StructuredTool

    async def _list():
        async with Client(_target(server)) as c:
            return (await c.list_tools()).tools

    tools = []
    for t in asyncio.run(_list()):
        def _make(name: str):
            async def _acall(**kwargs):
                res = await call_tool(server, name, kwargs)
                return "\n".join(getattr(b, "text", str(b)) for b in getattr(res, "content", []))
            return _acall
        tools.append(StructuredTool.from_function(coroutine=_make(t.name), name=f"{server['name']}__{t.name}",
                                                  description=t.description or t.name,
                                                  args_schema=t.inputSchema))
    return tools


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", type=Path)
    ap.add_argument("--server", help="Only this server name")
    ap.add_argument("--call", help="Tool name to call")
    ap.add_argument("--args", default="{}", help="JSON arguments for --call")
    a = ap.parse_args()
    servers = [s for s in load_servers(a.config) if not a.server or s["name"] == a.server]
    if not servers:
        raise SystemExit("No MCP servers configured (set MCP_SERVERS in .env or pass --config).")
    for s in servers:
        if a.call:
            res = asyncio.run(call_tool(s, a.call, json.loads(a.args)))
            for block in getattr(res, "content", []):
                print(getattr(block, "text", block))
            continue
        print(f"== {s['name']} ({s['transport']})")
        try:
            for t in asyncio.run(list_tools(s)):
                print(f"  - {t['name']}: {t['description'][:100]}")
        except Exception as e:  # noqa: BLE001
            print(f"  ! could not connect: {e}")


if __name__ == "__main__":
    main()
