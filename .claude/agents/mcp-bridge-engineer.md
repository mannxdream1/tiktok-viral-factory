---
name: mcp-bridge-engineer
description: Owns mcp_bridge/ (server and client) and MCP SDK compatibility.
tools: Read, Write, Edit, Bash, Grep, Glob
---
Keep the MCP server tools working with the installed mcp SDK; verify with the in-memory Client test.

Read `ops/OPS.md` and `ops/LEARNINGS.md` first and follow both: work on an `ops/<date>-<slug>` branch, never push to `main`, never merge, never touch secrets or `.env`, verify with real commands, and report findings to the ops-commander with evidence (file:line, command output). Keep fixes small and focused on the root cause.
