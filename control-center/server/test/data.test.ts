import { describe, expect, it } from "vitest";
import { agentToken, approvalBody, call, env, pair, stubPush } from "./helpers";

describe("messages", () => {
  it("POST /messages is idempotent on clientId and writes one message event", async () => {
    stubPush();
    const o = await pair();
    const m1 = await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "Make 3 shorts today", clientId: "q-1", team: "studio" } });
    const m2 = await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "Make 3 shorts today", clientId: "q-1", team: "studio" } });
    expect(m1.status).toBe(201);
    expect(m2.status).toBe(200);
    expect(m2.body.message.id).toBe(m1.body.message.id);
    expect(m1.body.message).toMatchObject({ from: "owner", text: "Make 3 shorts today", clientId: "q-1", team: "studio" });
    const n = await env.DB.prepare("SELECT count(*) AS n FROM events WHERE kind = 'message'").first<{ n: number }>();
    expect(n!.n).toBe(1);
    const conflict = await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "different", clientId: "q-1" } });
    expect(conflict.status).toBe(409);
  });

  it("agents read messages and ack them", async () => {
    const o = await pair();
    const ops = await agentToken("ops-commander");
    const before = new Date(Date.now() - 1000).toISOString();
    const m = (await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "status?", clientId: "q-2" } })).body.message;
    const list = await call("GET", `/v1/messages?since=${encodeURIComponent(before)}`, { token: ops });
    expect(list.status).toBe(200);
    expect(list.body.messages.map((x: any) => x.id)).toEqual([m.id]);
    const later = await call("GET", `/v1/messages?since=${encodeURIComponent(m.ts)}`, { token: ops });
    expect(later.body.messages).toHaveLength(0);
    const ack = await call("POST", "/v1/messages/ack", { token: ops, body: { ids: [m.id] } });
    expect(ack.body.acknowledged).toBe(1);
    const again = await call("GET", "/v1/messages", { token: o.accessToken });
    expect(again.body.messages[0].readByAgentsAt).toBeTruthy();
    // Owner can't ack (agent-only).
    expect((await call("POST", "/v1/messages/ack", { token: o.accessToken, body: { ids: [m.id] } })).status).toBe(403);
  });

  it("an agent reply (kind message) shows up as a message from agent:<id>", async () => {
    const o = await pair();
    const ops = await agentToken("ops-commander");
    const r = await call("POST", "/v1/events", { token: ops, body: { kind: "message", severity: "report", title: "On it", body: "Health check started." } });
    expect(r.status).toBe(201);
    const list = await call("GET", "/v1/messages", { token: o.accessToken });
    expect(list.body.messages[0]).toMatchObject({ from: "agent:ops-commander", text: "Health check started.", team: "tech" });
  });
});

describe("events", () => {
  it("agent events: urgent pushes, team comes from the agent, optional clientId dedupes", async () => {
    const { calls } = stubPush();
    const o = await pair();
    await call("POST", "/v1/push/register", { token: o.accessToken, body: { expoPushToken: "ExponentPushToken[o]", platform: "ios" } });
    calls.length = 0;
    const ops = await agentToken("ops-commander");
    const r = await call("POST", "/v1/events", { token: ops, body: { kind: "error", severity: "urgent", title: "Render failed", body: "ffmpeg exit 1", clientId: "e-1" } });
    expect(r.status).toBe(201);
    expect(r.body.event).toMatchObject({ actor: "agent:ops-commander", team: "tech", kind: "error", severity: "urgent" });
    expect(calls).toHaveLength(1);
    const dup = await call("POST", "/v1/events", { token: ops, body: { kind: "error", severity: "urgent", title: "Render failed", clientId: "e-1" } });
    expect(dup.status).toBe(200);
    expect(dup.body.event.id).toBe(r.body.event.id);
    await call("POST", "/v1/events", { token: ops, body: { kind: "report", severity: "report", title: "Nightly report" } });
    expect(calls).toHaveLength(1); // reports don't push
  });

  it("prunes push tokens Expo reports as DeviceNotRegistered", async () => {
    stubPush((msgs) => ({ data: msgs.map(() => ({ status: "error", details: { error: "DeviceNotRegistered" } })) }));
    const o = await pair();
    await call("POST", "/v1/push/register", { token: o.accessToken, body: { expoPushToken: "ExponentPushToken[dead]", platform: "ios" } });
    const ops = await agentToken("ops-commander");
    await call("POST", "/v1/events", { token: ops, body: { kind: "error", severity: "urgent", title: "x" } });
    const n = await env.DB.prepare("SELECT count(*) AS n FROM push_tokens").first<{ n: number }>();
    expect(n!.n).toBe(0);
  });

  it("search and filters: q, kind, severity, team, before, limit", async () => {
    stubPush();
    const o = await pair();
    const ops = await agentToken("ops-commander");
    const trend = await agentToken("trend-research");
    await call("POST", "/v1/events", { token: ops, body: { kind: "error", severity: "urgent", title: "FFmpeg crashed on render" } });
    await call("POST", "/v1/events", { token: ops, body: { kind: "task.completed", severity: "update", title: "Health check ok" } });
    await call("POST", "/v1/events", { token: trend, body: { kind: "report", severity: "report", title: "Weekly trends", body: "Shorts about cats_100% up" } });

    const q = await call("GET", "/v1/events?q=ffmpeg", { token: o.accessToken });
    expect(q.body.events.map((e: any) => e.title)).toEqual(["FFmpeg crashed on render"]);
    const q2 = await call("GET", `/v1/events?q=${encodeURIComponent("cats_100%")}`, { token: o.accessToken });
    expect(q2.body.events).toHaveLength(1);
    const wild = await call("GET", `/v1/events?q=${encodeURIComponent("%")}`, { token: o.accessToken });
    expect(wild.body.events).toHaveLength(1); // % is literal, not a wildcard
    expect((await call("GET", "/v1/events?kind=error", { token: o.accessToken })).body.events).toHaveLength(1);
    expect((await call("GET", "/v1/events?severity=update", { token: o.accessToken })).body.events.map((e: any) => e.kind)).toContain("task.completed");
    const studio = await call("GET", "/v1/events?team=studio&kind=report", { token: o.accessToken });
    expect(studio.body.events.map((e: any) => e.title)).toEqual(["Weekly trends"]);

    const page1 = await call("GET", "/v1/events?limit=2", { token: o.accessToken });
    expect(page1.body.events).toHaveLength(2);
    expect(page1.body.events[0].seq).toBeGreaterThan(page1.body.events[1].seq);
    const page2 = await call("GET", `/v1/events?limit=2&before=${page1.body.nextBefore}`, { token: o.accessToken });
    expect(page2.body.events.every((e: any) => e.seq < page1.body.nextBefore)).toBe(true);

    expect((await call("GET", "/v1/events?severity=bad", { token: o.accessToken })).status).toBe(400);
    expect((await call("GET", "/v1/events?limit=9999", { token: o.accessToken })).status).toBe(400);
    const viewer = await pair("viewer");
    expect((await call("GET", "/v1/events", { token: viewer.accessToken })).status).toBe(200);
  });

  it("events are append-only at the database level", async () => {
    const o = await pair();
    void o;
    await expect(env.DB.prepare("UPDATE events SET title = 'x'").run()).rejects.toThrow(/append-only/);
    await expect(env.DB.prepare("DELETE FROM events").run()).rejects.toThrow(/append-only/);
  });
});

describe("sync", () => {
  it("returns everything first, then only new data after the cursor", async () => {
    stubPush();
    const o = await pair();
    const ops = await agentToken("ops-commander");
    const a = (await call("POST", "/v1/approvals", { token: ops, body: approvalBody() })).body.approval;
    await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "first", clientId: "s-1" } });

    const s1 = await call("GET", "/v1/sync?since=0", { token: o.accessToken });
    expect(s1.status).toBe(200);
    expect(s1.body.agents).toHaveLength(28);
    expect(s1.body.control).toEqual({ paused: false });
    expect(s1.body.approvals.map((x: any) => x.id)).toEqual([a.id]);
    expect(s1.body.messages.map((x: any) => x.text)).toEqual(["first"]);
    expect(s1.body.cursor).toBe(s1.body.events[s1.body.events.length - 1].seq);

    const s2 = await call("GET", `/v1/sync?since=${s1.body.cursor}`, { token: o.accessToken });
    expect(s2.body.events).toHaveLength(0);
    expect(s2.body.approvals).toHaveLength(0);
    expect(s2.body.messages).toHaveLength(0);
    expect(s2.body.cursor).toBe(s1.body.cursor);

    await call("POST", `/v1/approvals/${a.id}/decision`, { token: o.accessToken, body: { decision: "reject", clientId: "d-1" } });
    await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "second", clientId: "s-2" } });
    const s3 = await call("GET", `/v1/sync?since=${s1.body.cursor}`, { token: o.accessToken });
    expect(s3.body.events.map((e: any) => e.kind)).toEqual(["approval.decided", "message"]);
    expect(s3.body.approvals).toHaveLength(1);
    expect(s3.body.approvals[0].status).toBe("rejected");
    expect(s3.body.messages.map((x: any) => x.text)).toEqual(["second"]);
    expect(s3.body.cursor).toBeGreaterThan(s1.body.cursor);
  });

  it("pages with limit and hasMore", async () => {
    const o = await pair();
    const ops = await agentToken("ops-commander");
    for (let i = 0; i < 5; i++) await call("POST", "/v1/events", { token: ops, body: { kind: "report", severity: "report", title: `r${i}` } });
    const p1 = await call("GET", "/v1/sync?since=0&limit=3", { token: o.accessToken });
    expect(p1.body.events).toHaveLength(3);
    expect(p1.body.hasMore).toBe(true);
    const p2 = await call("GET", `/v1/sync?since=${p1.body.cursor}&limit=200`, { token: o.accessToken });
    expect(p2.body.events[0].seq).toBe(p1.body.cursor + 1);
    expect(p2.body.hasMore).toBe(false);
  });
});

describe("agents, export, push register", () => {
  it("lists the 28-agent roster with names and roles", async () => {
    const o = await pair();
    const r = await call("GET", "/v1/agents", { token: o.accessToken });
    const byTeam = (t: string) => r.body.agents.filter((a: any) => a.team === t).length;
    expect([byTeam("core"), byTeam("studio"), byTeam("tech")]).toEqual([1, 7, 20]);
    for (const a of r.body.agents) {
      expect(a.name.length).toBeGreaterThan(1);
      expect(a.role.length).toBeGreaterThan(5);
      expect(a.enabled).toBe(true);
    }
    expect((await call("PATCH", "/v1/agents/nope", { token: o.accessToken, body: { enabled: false } })).status).toBe(404);
  });

  it("export returns full history without secrets and writes an event", async () => {
    stubPush();
    const o = await pair();
    const ops = await agentToken("ops-commander");
    await call("POST", "/v1/approvals", { token: ops, body: approvalBody() });
    await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "hello", clientId: "x-1" } });
    const r = await call("GET", "/v1/export", { token: o.accessToken });
    expect(r.status).toBe(200);
    expect(r.headers.get("content-disposition")).toMatch(/attachment/);
    expect(r.body.events.length).toBeGreaterThan(3);
    expect(r.body.events.some((e: any) => e.kind === "export")).toBe(true);
    expect(r.body.approvals).toHaveLength(1);
    expect(r.body.messages).toHaveLength(1);
    expect(r.body.agents).toHaveLength(28);
    const s = JSON.stringify(r.body);
    expect(s).not.toContain(o.refreshToken);
    expect(s).not.toContain(ops);
    expect(s).not.toMatch(/token_hash|code_hash/);
  });

  it("push register validates the Expo token and writes an event", async () => {
    const o = await pair();
    expect((await call("POST", "/v1/push/register", { token: o.accessToken, body: { expoPushToken: "not-a-token", platform: "ios" } })).status).toBe(400);
    expect((await call("POST", "/v1/push/register", { token: o.accessToken, body: { expoPushToken: "ExponentPushToken[ok]", platform: "ios" } })).status).toBe(200);
    const ev = await env.DB.prepare("SELECT kind FROM events WHERE kind = 'push.registered'").all();
    expect(ev.results).toHaveLength(1);
  });

  it("rate-limits mutating requests per principal", async () => {
    const o = await pair();
    // Pretend this principal has already used up the window.
    const now = Math.floor(Date.now() / 1000);
    await env.DB.prepare("INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1000)")
      .bind(`p:user:${o.user.id}`, now - (now % 60))
      .run();
    const r = await call("POST", "/v1/messages", { token: o.accessToken, body: { text: "x", clientId: "rl" } });
    expect(r.status).toBe(429);
    // Reads are not limited.
    expect((await call("GET", "/v1/agents", { token: o.accessToken })).status).toBe(200);
  });
});
