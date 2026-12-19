#!/usr/bin/env python3
"""mx: the agents' connector to the MmannXdream Control Center (see ../CONTRACT.md).

Standard library only. Configure with environment variables:
  MX_SERVER_URL   e.g. https://mmannxdream-control.<you>.workers.dev
  MX_AGENT_TOKEN  the agent's token (mxa_...), created by the owner; scoped to this agent only

Commands (exit codes: 0 ok, 2 paused/disabled, 3 not configured, 1 other error):
  mx.py control                          # exit 2 if the emergency stop is on -> agents must stop acting
  mx.py report --severity update --title "..." [--body "..."] [--kind report] [--team tech]
  mx.py request --title "..." --action github.open_pr --why "..." --expected "..." --risks "..."
                [--risk low|medium|high] [--irreversible] [--rollback "..."] [--payload '{"pr":12}']
  mx.py approvals [--status approved]     # this agent's approvals and their decisions (JSON)
  mx.py executed <approval-id> --ok|--failed --summary "..."
  mx.py messages [--since ISO] [--ack]    # the owner's instructions (JSON); --ack marks them read
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

TIMEOUT = 20


class NotConfigured(Exception):
    pass


class Paused(Exception):
    pass


class Client:
    def __init__(self, base: str | None = None, token: str | None = None):
        self.base = (base or os.environ.get("MX_SERVER_URL", "")).rstrip("/")
        self.token = token or os.environ.get("MX_AGENT_TOKEN", "")
        if not self.base or not self.token:
            raise NotConfigured("MX_SERVER_URL and MX_AGENT_TOKEN must be set")
        if not self.base.startswith("https://") and not self.base.startswith(("http://127.0.0.1", "http://localhost")):
            raise NotConfigured("MX_SERVER_URL must use https (http only for localhost)")

    def call(self, method: str, path: str, body: dict | None = None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": "application/json",
            "User-Agent": "mx-agent-client/1"})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:300]
            if e.code in (423, 403):
                raise Paused(f"{e.code}: {detail}") from None
            raise RuntimeError(f"{method} {path} -> {e.code}: {detail}") from None

    # --- API ---
    def control(self) -> dict:
        return self.call("GET", "/v1/control")

    def report(self, title: str, severity: str = "update", body: str = "", kind: str = "report",
               team: str | None = None, data: dict | None = None) -> dict:
        ev = {"title": title, "severity": severity, "kind": kind}
        if body:
            ev["body"] = body
        if team:
            ev["team"] = team
        if data:
            ev["data"] = data
        return self.call("POST", "/v1/events", ev)

    def request(self, **fields) -> dict:
        return self.call("POST", "/v1/approvals", fields)

    def approvals(self, status: str | None = None) -> dict:
        return self.call("GET", "/v1/approvals" + (f"?status={status}" if status else ""))

    def executed(self, approval_id: str, ok: bool, summary: str, artifacts: list | None = None) -> dict:
        body = {"ok": ok, "summary": summary}
        if artifacts:
            body["artifacts"] = artifacts
        return self.call("POST", f"/v1/approvals/{approval_id}/execution", body)

    def messages(self, since: str | None = None) -> dict:
        return self.call("GET", "/v1/messages" + (f"?since={since}" if since else ""))

    def ack(self, ids: list[str]) -> dict:
        return self.call("POST", "/v1/messages/ack", {"ids": ids})


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="mx.py", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("control")
    r = sub.add_parser("report")
    r.add_argument("--title", required=True); r.add_argument("--body", default="")
    r.add_argument("--severity", choices=["urgent", "update", "report"], default="update")
    r.add_argument("--kind", default="report"); r.add_argument("--team")
    q = sub.add_parser("request")
    for f in ("title", "action", "why", "expected", "risks"):
        q.add_argument(f"--{f}", required=True)
    q.add_argument("--risk", choices=["low", "medium", "high"], default="medium")
    q.add_argument("--irreversible", action="store_true"); q.add_argument("--rollback")
    q.add_argument("--payload", default="{}")
    a = sub.add_parser("approvals"); a.add_argument("--status")
    x = sub.add_parser("executed"); x.add_argument("id")
    g = x.add_mutually_exclusive_group(required=True); g.add_argument("--ok", action="store_true"); g.add_argument("--failed", action="store_true")
    x.add_argument("--summary", required=True)
    m = sub.add_parser("messages"); m.add_argument("--since"); m.add_argument("--ack", action="store_true")
    args = ap.parse_args(argv)
    try:
        c = Client()
        if args.cmd == "control":
            st = c.control()
            print(json.dumps(st))
            return 2 if st.get("paused") else 0
        if args.cmd == "report":
            out = c.report(args.title, args.severity, args.body, args.kind, args.team)
        elif args.cmd == "request":
            body = {"title": args.title, "action": args.action, "why": args.why, "expectedResult": args.expected,
                    "risks": args.risks, "risk": args.risk, "reversible": not args.irreversible,
                    "payload": json.loads(args.payload)}
            if args.rollback:
                body["rollback"] = args.rollback
            out = c.request(**body)
        elif args.cmd == "approvals":
            out = c.approvals(args.status)
        elif args.cmd == "executed":
            out = c.executed(args.id, bool(args.ok), args.summary)
        else:
            out = c.messages(args.since)
            if args.ack:
                ids = [msg["id"] for msg in out.get("messages", []) if msg.get("from") == "owner"]
                if ids:
                    c.ack(ids)
        print(json.dumps(out, indent=2))
        return 0
    except NotConfigured as e:
        print(f"mx: not configured ({e}); skipping control-center step", file=sys.stderr)
        return 3
    except Paused as e:
        print(f"mx: blocked by the owner's controls ({e}). Stop and do not act.", file=sys.stderr)
        return 2
    except Exception as e:  # noqa: BLE001
        print(f"mx: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
